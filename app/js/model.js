// Everything the screens show, worked out from the stored records.

import { ledger, monthSummary, byUrgency } from './accounts.js';

function group(records, key) {
  const out = new Map();
  for (const rec of records) {
    if (!out.has(rec[key])) out.set(rec[key], []);
    out.get(rec[key]).push(rec);
  }
  return out;
}

const newestFirst = (a, b) => b.createdAt - a.createdAt;
const byDate = (a, b) => (a.date === b.date ? newestFirst(a, b) : a.date < b.date ? 1 : -1);
export const byPlace = (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.createdAt - b.createdAt;

/**
 * One row per shop: { shop, photos, tenancy, payments, book, past }. An empty shop has no tenancy
 * and no book. `past` holds the accounts of everyone who rented it before.
 */
export function readModel(store, today) {
  const payments = group(store.all('payment'), 'tenancyId');
  const tenancies = group(store.all('tenancy'), 'shopId');
  const photos = group(store.all('photo'), 'shopId');

  const rows = store.all('shop').map((shop) => {
    const accounts = (tenancies.get(shop.id) ?? []).sort(newestFirst).map((tenancy) => {
      const own = (payments.get(tenancy.id) ?? []).sort(byDate);
      return { tenancy, payments: own, book: ledger(tenancy, own, today) };
    });
    const now = accounts.find((a) => !a.tenancy.leftOn);
    return { shop, photos: (photos.get(shop.id) ?? []).sort(byPlace), past: accounts.filter((a) => a !== now), ...now };
  }).sort(byUrgency);

  const late = [];
  for (const row of rows) {
    if (row.book?.overdue > 0) late.push(row);
    for (const old of row.past) if (old.book.overdue > 0) late.push({ ...row, ...old, gone: true });
  }
  late.sort((a, b) => b.book.lateMonths - a.book.lateMonths || b.book.overdue - a.book.overdue);

  return {
    today, rows, late,
    byId: new Map(rows.map((r) => [r.shop.id, r])),
    vacant: rows.filter((r) => !r.tenancy).length,
    totals: monthSummary(rows.flatMap((r) => [...(r.tenancy ? [r] : []), ...r.past]), today),
  };
}

/** Letters people type interchangeably count as the same when searching. */
export function plain(text) {
  return String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u064b-\u065f\u0670\u0300-\u036f]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/[ىیئ]/g, 'ي').replace(/[ةەھ]/g, 'ه').replace(/ک/g, 'ك').replace(/ؤ/g, 'و')
    .replace(/[٠-٩۰-۹]/g, (d) => String(d.charCodeAt(0) & 0xf));
}

export function search(rows, text, filter = 'all') {
  const words = plain(text).split(/\s+/).filter(Boolean);
  return rows.filter((row) => {
    if (filter === 'late' && !(row.book?.overdue > 0)) return false;
    if (filter === 'vacant' && row.tenancy) return false;
    const hay = plain([row.shop.name, row.shop.area, row.tenancy?.name, row.tenancy?.phone].join(' '));
    return words.every((w) => hay.includes(w));
  });
}
