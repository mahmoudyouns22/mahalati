// The three languages: choosing one, and writing dates, money and counts in it.

import ar from './lang/ar.js';
import ckb from './lang/ckb.js';
import en from './lang/en.js';
import { isoDate, monthOf, dayOf, yearOf, daysBetween } from './dates.js';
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
export const count = (n, unit, id = current) => WORDS[id].count(n, unit);
export const defaultMessage = (id) => WORDS[id].message;
export const partNames = (id) => WORDS[id].parts;

export const amount = (n, currency, id = current) => `${grouped(n)} ${WORDS[id].currency[currency]}`;
export const currencyName = (currency) => WORDS[current].currency[currency];

const nameOf = (month, id) => WORDS[id].months[Number(month.slice(5, 7)) - 1];
export const shortMonth = (month) => WORDS[current].monthsShort[Number(month.slice(5, 7)) - 1];

/** The year is written only when it is not this year. */
export function monthLabel(month, id = current) {
  const year = yearOf(month);
  return year === new Date().getFullYear() ? nameOf(month, id) : `${nameOf(month, id)} ${year}`;
}

export const dateLabel = (date) => `${dayOf(date)} ${monthLabel(monthOf(date))}`;

/** A device nobody has named is called "phone" or "laptop" in the language it was set up in. It is shown in this one. */
export function deviceLabel(name) {
  const key = ['set.phone', 'set.laptop'].find((k) => languages.some((l) => WORDS[l.id][k] === name));
  return key ? t(key) : name;
}

/** "today", "yesterday" or the date itself. */
export function dayLabel(date) {
  const ago = daysBetween(date, isoDate());
  if (ago === 0) return t('when.todayDay');
  if (ago === 1) return t('when.yesterdayDay');
  return dateLabel(date);
}

/** How long ago a moment was. */
export function when(ms) {
  if (Date.now() - ms < 60000) return t('when.now');
  const then = new Date(ms);
  const date = isoDate(then);
  const ago = daysBetween(date, isoDate());
  const time = `${String(then.getHours()).padStart(2, '0')}:${String(then.getMinutes()).padStart(2, '0')}`;
  if (ago <= 0) return t('when.today', { time });
  if (ago === 1) return t('when.yesterday', { time });
  if (ago < 7) return t('when.ago', { days: count(ago, 'day') });
  return dateLabel(date);
}

/** What the rent in a reminder is for: the unpaid months, and any debt from before. */
export function periodText(book, id = current) {
  const names = book.asked.map((m) => monthLabel(m.month, id));
  const period = names.length ? WORDS[id].period(names, names[0], names[names.length - 1]) : '';
  return book.oldDebtLeft ? WORDS[id].oldDebt(period) : period;
}
