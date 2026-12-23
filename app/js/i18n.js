// The three languages: choosing one, and writing dates, money and counts in it.

import ar from './lang/ar.js';
import ckb from './lang/ckb.js';
import en from './lang/en.js';
import { isoDate, monthOf, monthNumber, dayOf, yearOf, addMonths } from './dates.js';
import { grouped } from './format.js';

const WORDS = { ar, ckb, en };

export const languages = [
  { id: 'ar', name: 'العربية' },
  { id: 'ckb', name: 'کوردی' },
  { id: 'en', name: 'English' },
];

let current = 'ar';
export const lang = () => current;

export function setLang(id) {
  current = WORDS[id] ? id : 'ar';
  const root = document.documentElement;
  root.lang = current;
  root.dir = current === 'en' ? 'ltr' : 'rtl';
  document.title = t('app.name');
}

const fill = (text, vars) => (vars ? text.replace(/\{(\w+)\}/g, (all, key) => vars[key] ?? all) : text);

export const t = (key, vars, id = current) => fill(WORDS[id][key], vars);
/** The same sentence, turned round where the owner is the one who pays. */
export function say(row, key, vars) {
  const own = `mine.${key.replace(/\.(.)/, (all, letter) => letter.toUpperCase())}`;
  return t(row?.renting && WORDS[current][own] ? own : key, vars);
}
export const count = (n, unit, id = current) => WORDS[id].count(n, unit);
export const defaultMessage = (id) => WORDS[id].message;
export const partNames = (id) => WORDS[id].parts;

export const amount = (n, currency, id = current) => `${grouped(n)} ${WORDS[id].currency[currency]}`;
export const currencyName = (currency) => WORDS[current].currency[currency];

/** Dates are numbers, the day first. The year is always there: it shows which end is the day, whichever way the line runs. */
export const dateLabel = (date) => `${dayOf(date)}/${monthNumber(date)}/${yearOf(date)}`;
export const monthDigits = (month) => `${monthNumber(month)}/${yearOf(month)}`;

/** A month in a sentence, "شهر 12". The year joins it when that is not this year, or when `full` asks for it. */
export const monthLabel = (month, id = current, full = yearOf(month) !== yearOf(isoDate())) => WORDS[id].month(full ? monthDigits(month) : monthNumber(month), monthDigits(month));

/** The first and last month of a tenant who left. In words, because a dash between two numbers reads backwards in a right-to-left line. */
export const spanLabel = ({ firstMonth, endMonth }) => (endMonth && endMonth !== firstMonth ? t('arc.span', { from: monthDigits(firstMonth), to: monthDigits(endMonth) }) : monthDigits(firstMonth));

/** A device nobody has named is called "phone" or "laptop" in the language it was set up in. It is shown in this one. */
export function deviceLabel(name) {
  const key = ['set.phone', 'set.laptop'].find((k) => languages.some((l) => WORDS[l.id][k] === name));
  return key ? t(key) : name;
}

/** A moment that has passed: today by its time, any other day by its date and time. */
export function when(ms) {
  if (Date.now() - ms < 60000) return t('when.now');
  const then = new Date(ms);
  const time = `${String(then.getHours()).padStart(2, '0')}:${String(then.getMinutes()).padStart(2, '0')}`;
  return isoDate(then) === isoDate() ? t('when.today', { time }) : `${dateLabel(isoDate(then))} ${time}`;
}

/** What the rent in a reminder is for: the unpaid months, and any debt from before. */
export function periodText(book, id = current) {
  // One month from another year puts the year on all of them, so 12/2026 never stands beside a bare 1.
  const full = book.asked.some((m) => yearOf(m.month) !== yearOf(isoDate()));
  const names = book.asked.map((m) => monthLabel(m.month, id, full));
  const period = names.length ? WORDS[id].period(names, names[0], names[names.length - 1]) : '';
  return book.oldDebtLeft ? WORDS[id].oldDebt(period) : period;
}

/** Two months up to this one, for the screen where the reminder is edited. */
export const samplePeriod = (id) => periodText({ asked: [-1, 0].map((n) => ({ month: addMonths(monthOf(isoDate()), n) })) }, id);
