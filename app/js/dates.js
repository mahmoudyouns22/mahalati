// Dates are plain text, 'YYYY-MM-DD', and months are 'YYYY-MM', both in the phone's own time zone.
// They sort and compare correctly as text, and never slip by a day the way Date objects can.

const two = (n) => String(n).padStart(2, '0');

export const isoDate = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const monthOf = (date) => date.slice(0, 7);
export const dayOf = (date) => Number(date.slice(8, 10));
export const yearOf = (text) => Number(text.slice(0, 4));
export const monthNumber = (text) => Number(text.slice(5, 7));

export function addMonths(month, n) {
  const index = yearOf(month) * 12 + monthNumber(month) - 1 + n;
  return `${Math.floor(index / 12)}-${two((index % 12) + 1)}`;
}

export const daysInMonth = (month) => new Date(yearOf(month), monthNumber(month), 0).getDate();

/** Day 31 of a 30-day month becomes its last day. */
export const dateInMonth = (month, day) => `${month}-${two(Math.min(day, daysInMonth(month)))}`;

const utc = (date) => Date.UTC(yearOf(date), monthNumber(date) - 1, dayOf(date));

export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / 86400000);

export function isDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text ?? '')) return false;
  const month = monthNumber(text);
  return month >= 1 && month <= 12 && dayOf(text) >= 1 && dayOf(text) <= daysInMonth(monthOf(text));
}
