// What each tenant owes. Nothing here is stored: it is worked out from the rent and the payments
// every time, so a corrected price or payment can never leave a stale total behind.

import { monthOf, addMonths, dateInMonth } from './dates.js';
import { convert } from './rate.js';

/** The currency of every amount in an account that does not name its own: the one it started in. */
export const firstCurrency = (tenancy) => tenancy.was ?? tenancy.currency;

/** What an amount is worth in the account's currency today. A rent moved to dollars keeps its old months in dinars. */
export const worth = (tenancy, { amount, currency = firstCurrency(tenancy) }) => convert(amount, currency, tenancy.currency, tenancy.per100);

/** Under half a dinar or half a dollar is only a leftover of converting, never a debt. */
const clean = (n) => (n < 0.5 ? 0 : n);

/** Rent for one month. `rents` is sorted, and each price holds from its month until the next one. */
export function rentFor(tenancy, month) {
  let current = tenancy.rents[0];
  for (const rent of tenancy.rents) if (rent.from <= month) current = rent;
  return worth(tenancy, current);
}

export function dueDate(tenancy, month) {
  const date = dateInMonth(month, tenancy.dueDay);
  return date < tenancy.startDate ? tenancy.startDate : date;
}

/**
 * What changes in the tenancy when the rent changes from one month on. Earlier months, and any later
 * price already set, stay. With another currency the account itself moves to it, at `per100`.
 */
export function newRent(tenancy, from, amount, currency = tenancy.currency, per100 = null) {
  const moved = currency !== tenancy.currency;
  const rent = moved || tenancy.was ? { from, amount, currency } : { from, amount };
  const rents = [...tenancy.rents.filter((r) => r.from !== from), rent].sort((a, b) => (a.from < b.from ? -1 : 1));
  return moved ? { rents, was: firstCurrency(tenancy), currency, per100 } : { rents };
}

function monthState(left, rent, due, today) {
  if (left <= 0) return 'paid';
  if (due > today) return 'soon';
  if (due === today) return 'today';
  return left < rent ? 'part' : 'late';
}

/**
 * The tenant's account on a given day. Money goes to the oldest debt first: what was owed before
 * the app, then month by month, and whatever is left over pays the months ahead.
 */
export function ledger(tenancy, payments, today) {
  const paidTotal = payments.reduce((sum, p) => sum + worth(tenancy, p), 0);
  const oldDebt = worth(tenancy, { amount: tenancy.oldDebt || 0 });
  const oldDebtLeft = clean(oldDebt - paidTotal);
  let pool = clean(paidTotal - oldDebt);

  const thisMonth = monthOf(today);
  const farthest = addMonths(thisMonth, 60);
  const months = [];
  for (let month = tenancy.firstMonth; ; month = addMonths(month, 1)) {
    if (tenancy.endMonth && month > tenancy.endMonth) break;
    if (month > thisMonth && (pool <= 0 || month > farthest)) break;
    const rent = rentFor(tenancy, month);
    const left = clean(rent - pool);
    const paid = rent - left;
    pool = clean(pool - paid);
    const due = dueDate(tenancy, month);
    months.push({ month, rent, paid, left, due, state: monthState(left, rent, due, today) });
  }

  const unpaid = months.filter((m) => m.left > 0);
  const behind = unpaid.filter((m) => m.due < today);
  const overdue = oldDebtLeft + behind.reduce((sum, m) => sum + m.left, 0);
  const asked = unpaid.filter((m) => m.due <= today);
  const dueToday = asked.reduce((sum, m) => sum + m.left, 0) + oldDebtLeft - overdue;

  let next = unpaid.find((m) => m.due > today) ?? null;
  if (!next && !tenancy.endMonth) {
    const month = months.length ? addMonths(months[months.length - 1].month, 1) : tenancy.firstMonth;
    const rent = rentFor(tenancy, month);
    next = { month, rent, paid: 0, left: rent, due: dueDate(tenancy, month), state: 'soon' };
  }

  let paidUntil = null;
  if (!oldDebtLeft) for (const m of months) { if (m.left > 0) break; paidUntil = m.month; }

  let state = 'paid';
  if (overdue > 0) state = oldDebtLeft > 0 || behind.some((m) => m.paid === 0) ? 'late' : 'part';
  else if (dueToday > 0) state = 'today';
  else if (unpaid.some((m) => m.month <= thisMonth)) state = 'soon';
  else if (!months.length && !tenancy.endMonth) state = 'soon';

  return {
    months, oldDebt, oldDebtLeft, paidTotal, overdue, dueToday,
    owed: overdue + dueToday,
    lateMonths: behind.length,
    behind, asked, next, paidUntil, state,
    credit: tenancy.endMonth ? pool : 0,
  };
}

/** This month's rent across all shops, one total per currency, never mixed. */
export function monthSummary(books, today) {
  const month = monthOf(today);
  const totals = new Map();
  for (const { tenancy, book } of books) {
    const t = totals.get(tenancy.currency) ?? { currency: tenancy.currency, expected: 0, received: 0, older: 0 };
    t.older += book.oldDebtLeft;
    for (const m of book.months) {
      if (m.month === month) { t.expected += m.rent; t.received += m.paid; }
      else if (m.month < month) t.older += m.left;
    }
    totals.set(tenancy.currency, t);
  }
  return [...totals.values()]
    .filter((t) => t.expected || t.older)
    .sort((a, b) => (a.currency === 'IQD' ? -1 : b.currency === 'IQD' ? 1 : 0));
}

const ORDER = { late: 0, part: 1, today: 2, soon: 3, paid: 4 };

/** Whoever needs chasing comes first, then whoever is due next, then the settled, then empty shops. */
export function byUrgency(a, b) {
  if (!a.book || !b.book) return (a.book ? 0 : 1) - (b.book ? 0 : 1) || a.shop.createdAt - b.shop.createdAt;
  const step = ORDER[a.book.state] - ORDER[b.book.state];
  if (step) return step;
  if (a.book.state === 'soon') return a.book.next.due < b.book.next.due ? -1 : 1;
  return b.book.lateMonths - a.book.lateMonths || a.shop.createdAt - b.shop.createdAt;
}

/** How far down the shutter is: 0 open and lit, 1 fully closed. */
export function shutter(book) {
  if (!book) return 0;
  if (book.state === 'late') return 1;
  if (book.state !== 'part') return 0;
  const m = book.behind[0];
  return Math.min(0.8, Math.max(0.3, m.left / m.rent));
}
