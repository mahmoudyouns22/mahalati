import test from 'node:test';
import assert from 'node:assert/strict';
import { ledger, newRent, rentFor, monthSummary, byUrgency, shutter } from '../app/js/accounts.js';

const tenancy = (over = {}) => ({
  id: 't', startDate: '2026-03-01', dueDay: 1, firstMonth: '2026-03', oldDebt: 0, currency: 'IQD',
  rents: [{ from: '2026-03', amount: 400000 }], endMonth: null, ...over,
});
const pay = (...amounts) => amounts.map((amount) => ({ amount }));
const TODAY = '2026-12-19';

test('existing tenant: total paid so far gives what is left', () => {
  const book = ledger(tenancy(), pay(3850000), TODAY);
  assert.equal(book.months.length, 10);
  assert.equal(book.owed, 150000);
  assert.equal(book.state, 'part');
  assert.equal(book.lateMonths, 1);
  assert.equal(book.paidUntil, '2026-11');
  assert.ok(Math.abs(shutter(book) - 0.375) < 1e-9);
});

test('nothing paid for a month is late, and the shutter is fully down', () => {
  const book = ledger(tenancy(), pay(3600000), TODAY);
  assert.equal(book.state, 'late');
  assert.equal(book.owed, 400000);
  assert.equal(shutter(book), 1);
});

test('two months behind', () => {
  const book = ledger(tenancy(), pay(3200000), TODAY);
  assert.equal(book.lateMonths, 2);
  assert.equal(book.overdue, 800000);
  assert.deepEqual(book.behind.map((m) => m.month), ['2026-11', '2026-12']);
});

test('money goes to the oldest month first, not the month it was paid in', () => {
  const book = ledger(tenancy(), pay(400000, 100000), '2026-05-10');
  assert.deepEqual(book.months.map((m) => m.paid), [400000, 100000, 0]);
});

test('advance payments cover the months ahead', () => {
  const book = ledger(tenancy(), pay(4000000, 800000), TODAY);
  assert.equal(book.state, 'paid');
  assert.equal(book.paidUntil, '2027-02');
  assert.equal(book.next.month, '2027-03');
  assert.equal(book.owed, 0);
});

test('not late on the due day itself, late the day after', () => {
  const t = tenancy({ startDate: '2026-12-19', dueDay: 19, firstMonth: '2026-12' });
  assert.equal(ledger(t, [], '2026-12-19').state, 'today');
  assert.equal(ledger(t, [], '2026-12-19').dueToday, 400000);
  assert.equal(ledger(t, [], '2026-12-19').overdue, 0);
  assert.equal(ledger(t, [], '2026-12-20').state, 'late');
});

test('before the due day the month is only coming up', () => {
  const t = tenancy({ dueDay: 25, startDate: '2026-03-25' });
  const book = ledger(t, pay(400000 * 9), TODAY);
  assert.equal(book.state, 'soon');
  assert.equal(book.owed, 0);
  assert.equal(book.next.due, '2026-12-25');
});

test('day 31 falls on the last day of short months', () => {
  const t = tenancy({ startDate: '2026-01-31', dueDay: 31, firstMonth: '2026-01', rents: [{ from: '2026-01', amount: 100 }] });
  const book = ledger(t, [], '2026-04-30');
  assert.deepEqual(book.months.map((m) => m.due), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
});

test('debt from before the app is paid off before any month', () => {
  const t = tenancy({ firstMonth: '2026-12', oldDebt: 500000 });
  let book = ledger(t, pay(300000), TODAY);
  assert.equal(book.oldDebtLeft, 200000);
  assert.equal(book.owed, 600000);
  assert.equal(book.state, 'late');
  book = ledger(t, pay(900000), TODAY);
  assert.equal(book.oldDebtLeft, 0);
  assert.equal(book.state, 'paid');
});

test('a new price starts from its month and leaves old months alone', () => {
  const t = tenancy(newRent(tenancy(), '2026-12', 500000));
  const book = ledger(t, pay(3600000), TODAY);
  assert.equal(book.months.at(-2).rent, 400000);
  assert.equal(book.months.at(-1).rent, 500000);
  assert.equal(book.owed, 500000);
  assert.deepEqual(newRent(t, '2026-12', 450000).rents.map((r) => r.amount), [400000, 450000]);
  assert.deepEqual(newRent(t, '2026-06', 1).rents.map((r) => r.from), ['2026-03', '2026-06', '2026-12']);
});

test('a rent moved to dollars keeps its paid months paid, and the debt is worth the same', () => {
  const before = tenancy();
  const payments = pay(3200000);
  const t = tenancy(newRent(before, '2027-01', 280, 'USD', 142000));
  assert.deepEqual([t.currency, t.was, t.per100], ['USD', 'IQD', 142000]);
  const book = ledger(t, payments, TODAY);
  assert.deepEqual(book.months.map((m) => m.state), ledger(before, payments, TODAY).months.map((m) => m.state));
  assert.equal(Math.round(book.owed), 563);
  assert.equal(rentFor(t, '2027-01'), 280);
  assert.equal(Math.round(rentFor(t, '2026-12')), 282);
  // The amount on the screen is whole dollars. Paying it settles the account.
  const settled = ledger(t, [...payments, { amount: 563, currency: 'USD' }], TODAY);
  assert.equal(settled.owed, 0);
  assert.equal(settled.state, 'paid');
  // January is charged in dollars, with nothing left over from the old months.
  const january = ledger(t, [...payments, { amount: 563, currency: 'USD' }], '2027-01-02');
  assert.equal(january.owed, 280);
});

test('a rent can move to dollars and back without touching what was already paid', () => {
  const dollars = tenancy(newRent(tenancy(), '2026-10', 280, 'USD', 142000));
  const back = { ...dollars, ...newRent(dollars, '2026-12', 420000, 'IQD', 150000) };
  assert.deepEqual([back.currency, back.was, back.per100], ['IQD', 'IQD', 150000]);
  const payments = [...pay(400000 * 7), { amount: 560, currency: 'USD' }];
  const book = ledger(back, payments, TODAY);
  assert.deepEqual(book.months.slice(-3).map((m) => [m.month, m.rent, m.left]), [['2026-10', 420000, 0], ['2026-11', 420000, 0], ['2026-12', 420000, 420000]]);
  assert.equal(book.owed, 420000);
});

test('an old debt stays in the currency it was written in', () => {
  const t = tenancy({ firstMonth: '2026-12', oldDebt: 710000, ...newRent(tenancy({ firstMonth: '2026-12', rents: [{ from: '2026-12', amount: 400000 }] }), '2027-01', 280, 'USD', 142000) });
  const book = ledger(t, [], TODAY);
  assert.equal(book.oldDebtLeft, 500);
});

test('a tenant who left is charged up to the last month and no further', () => {
  const t = tenancy({ endMonth: '2026-10' });
  const book = ledger(t, pay(3000000), TODAY);
  assert.equal(book.months.at(-1).month, '2026-10');
  assert.equal(book.owed, 200000);
  assert.equal(book.next, null);
  assert.equal(ledger(t, pay(3300000), TODAY).credit, 100000);
});

test('a tenancy that starts next month owes nothing yet', () => {
  const book = ledger(tenancy({ startDate: '2027-01-05', dueDay: 5, firstMonth: '2027-01' }), [], TODAY);
  assert.equal(book.owed, 0);
  assert.equal(book.state, 'soon');
  assert.equal(book.next.due, '2027-01-05');
});

test('free months do not loop forever when there is money left over', () => {
  const t = tenancy({ rents: [{ from: '2026-03', amount: 0 }] });
  const book = ledger(t, pay(1000), TODAY);
  assert.equal(book.state, 'paid');
  assert.ok(book.months.length < 100);
});

test('money is never lost or invented, whatever the mix', () => {
  let seed = 7;
  const random = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let i = 0; i < 400; i++) {
    const rents = [{ from: '2026-03', amount: 1000 * (1 + random(500)) }];
    const t = tenancy({ dueDay: 1 + random(31), oldDebt: 1000 * random(300), rents: random(2) ? newRent({ rents }, '2026-08', 1000 * (1 + random(500))).rents : rents, endMonth: random(4) ? null : '2026-09' });
    const payments = pay(...Array.from({ length: random(8) }, () => 1000 * random(900)));
    const book = ledger(t, payments, TODAY);
    const spent = (book.oldDebt - book.oldDebtLeft) + book.months.reduce((s, m) => s + m.paid, 0) + book.credit;
    assert.equal(spent, book.paidTotal);
    assert.equal(book.owed, book.oldDebtLeft + book.months.filter((m) => m.due <= TODAY).reduce((s, m) => s + m.left, 0));
  }
});

test('dinars and dollars are never added together', () => {
  const a = tenancy(), b = tenancy({ currency: 'USD', rents: [{ from: '2026-03', amount: 500 }] });
  const totals = monthSummary([a, b].map((t) => ({ tenancy: t, book: ledger(t, pay(t.currency === 'USD' ? 4500 : 3850000), TODAY) })), TODAY);
  assert.deepEqual(totals, [
    { currency: 'IQD', expected: 400000, received: 250000, older: 0 },
    { currency: 'USD', expected: 500, received: 0, older: 0 },
  ]);
});

test('the list puts late tenants first and empty shops last', () => {
  const row = (name, paid, t = tenancy()) => ({ shop: { name, createdAt: 1 }, book: ledger(t, pay(paid), TODAY) });
  const rows = [
    { shop: { name: 'empty', createdAt: 0 }, book: null },
    row('paid', 4000000), row('part', 3850000), row('two behind', 3200000), row('one behind', 3600000),
  ];
  assert.deepEqual(rows.sort(byUrgency).map((r) => r.shop.name), ['two behind', 'one behind', 'part', 'paid', 'empty']);
});
