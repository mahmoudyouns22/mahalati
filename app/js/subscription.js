// The yearly fee for the app itself. The seller's panel writes the dates and the app follows them:
// a message during the last 30 days, then a locked screen showing the seller's number.
// Records are never touched. They stay on the device and on GitHub, and open again the moment
// the seller says so.

import { daysBetween, dateInMonth, addMonths, monthOf, dayOf } from './dates.js';

export const WARN_DAYS = 30;

export function subscriptionState(sub, today) {
  if (sub?.stopped) return { state: 'locked' };
  if (!sub?.paidUntil) return { state: 'none' };
  const daysLeft = daysBetween(today, sub.paidUntil);
  if (daysLeft + (sub.graceDays ?? 0) < 0) return { state: 'locked', daysLeft };
  return { state: daysLeft <= WARN_DAYS ? 'ending' : 'active', daysLeft };
}

/** One more year. Paying a little late keeps the anniversary, paying much later starts from today. */
export function nextYear(paidUntil, today) {
  const from = paidUntil && daysBetween(paidUntil, today) <= 60 ? paidUntil : today;
  return dateInMonth(addMonths(monthOf(from), 12), dayOf(from));
}
