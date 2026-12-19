// Dinars and dollars. The day's rate is typed in by the owner and never looked up, and every amount
// stays stored in the currency it was agreed or paid in.

export const OTHER = { IQD: 'USD', USD: 'IQD' };

/**
 * The rate as dinars for 100 dollars, from however it was typed: 142,000 for a hundred dollars,
 * 1,420 for one dollar, or 142 the way people say it.
 */
export function readRate(typed) {
  if (!typed) return null;
  const per100 = typed < 1000 ? typed * 1000 : typed < 10000 ? typed * 100 : typed;
  return per100 >= 50000 && per100 < 1000000 ? per100 : null;
}

export function convert(n, from, to, per100) {
  if (from === to) return n;
  return to === 'USD' ? (n * 100) / per100 : (n * per100) / 100;
}

/**
 * What money handed over in the other currency counts for in the account. `targets` are amounts the
 * screen offered rounded, like the whole debt. Paying one of them settles exactly that, so rounding
 * never leaves a few dinars behind.
 */
export function countsFor(typed, from, to, per100, targets = []) {
  const meant = targets.find((n) => n > 0 && Math.round(convert(n, to, from, per100)) === typed);
  return meant === undefined ? Math.round(convert(typed, from, to, per100)) : Math.round(meant * 100) / 100;
}

/** view: { to, per100 } when the owner wants every price in one currency, or null for each in its own. */
export const inView = (n, currency, view) => (view ? [convert(n, currency, view.to, view.per100), view.to] : [n, currency]);

/** Totals kept per currency, joined into a single one when the owner asked for that. */
export function joinTotals(totals, view) {
  if (!view || !totals.length) return totals;
  const joined = { currency: view.to, expected: 0, received: 0, older: 0 };
  for (const total of totals) for (const key of ['expected', 'received', 'older']) joined[key] += inView(total[key], total.currency, view)[0];
  return [joined];
}
