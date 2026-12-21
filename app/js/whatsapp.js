// Opens WhatsApp with the message already written. The person presses send.

import { waNumber } from './format.js';
import { amount, periodText, samplePeriod, defaultMessage, partNames, t, lang } from './i18n.js';

/** An iPhone app opened from the home screen can only reach WhatsApp through its own address. */
const onIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export function waLink(phone, text = '') {
  const number = waNumber(phone);
  if (!number) return null;
  const query = text ? encodeURIComponent(text) : '';
  if (onIphone()) return `whatsapp://send?phone=${number}${query && `&text=${query}`}`;
  return `https://wa.me/${number}${query && `?text=${query}`}`;
}

/** For an activation link. It goes straight to the WhatsApp app, never through a web address, and WhatsApp asks who it is for. */
export const waShare = (text) => `whatsapp://send?text=${encodeURIComponent(text)}`;

export const templateFor = (store, id) => store.get('setting', 'messages')?.[id] || defaultMessage(id);

export function reminderText(store, { tenancy, shop, book }) {
  const id = tenancy.lang ?? lang();
  const parts = {
    name: tenancy.name,
    shop: shop.name,
    amount: amount(book.owed, tenancy.currency, id),
    period: periodText(book, id),
  };
  // "محل {shop}" for a shop called "محل الزاوية" would say the word twice.
  const first = shop.name.split(' ')[0];
  return templateFor(store, id).replaceAll(`${first} {shop}`, '{shop}').replace(/\{(\w+)\}/g, (all, key) => parts[key] ?? all);
}

/** The blanks of a message are stored as {name} and shown in the message's own language, {الاسم}. */
export const showParts = (text, id) => text.replace(/\{(\w+)\}/g, (all, key) => (partNames(id)[key] ? `{${partNames(id)[key]}}` : all));
export function readParts(text, id) {
  let out = text;
  for (const [key, word] of Object.entries(partNames(id))) out = out.replaceAll(`{${word}}`, `{${key}}`);
  return out;
}

/** What an example tenant would receive, for the screen where the message is edited. */
export function previewText(template, id) {
  const parts = { name: t('msg.sampleName', null, id), shop: t('msg.sampleShop', null, id), amount: amount(500000, 'IQD', id), period: samplePeriod(id) };
  return template.replace(/\{(\w+)\}/g, (all, key) => parts[key] ?? all);
}
