// One shop, drawn as its own front on the street. The shutter comes down as the debt grows,
// and the light is on only when the rent is paid.

import { html } from '../../vendor/preact.js';
import { Icon, useApp } from './parts.js';
import { shutter } from '../accounts.js';
import { money } from '../format.js';
import { t, count, amount, dateLabel, monthLabel } from '../i18n.js';
import { inView } from '../rate.js';
import { monthOf } from '../dates.js';

export const TYPES = {
  barber: 'scissors', market: 'basket', phones: 'device-mobile', restaurant: 'tools-kitchen-2',
  cafe: 'coffee', pharmacy: 'pill', clothes: 'shirt', bakery: 'bread', sweets: 'cake', gold: 'diamond',
  shoes: 'shoe', laundry: 'wash-machine', gym: 'barbell', workshop: 'tool', office: 'briefcase', other: 'building-store',
};
export const typeIcon = (type) => TYPES[type] ?? TYPES.other;

/** The same shop always gets the same colours and roof, on every device. */
function looks(id) {
  let n = 2166136261;
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  n = (n ^ (n >>> 15)) >>> 0;
  return `skin-${n % 8} roof-${(n >>> 9) % 4}`;
}

/** `own` keeps the amount in the account's own currency, whatever the street is shown in. */
export function Front({ row, photo, own, class: extra = '' }) {
  const { store, view } = useApp();
  const { shop, book, photos, tenancy } = row;
  const picture = photo ?? (photos[0] && store.thumbs.get(photos[0].id)?.thumb);
  const state = book?.state ?? 'vacant';
  const owes = book?.overdue > 0;
  return html`<span class=${`front ${looks(shop.id)} ${extra}`} data-state=${state} style=${{ '--shut': shutter(book) }}>
    <span class="f-roof"><span class="f-medal"><${Icon} name=${typeIcon(shop.type)} /></span></span>
    <span class="f-wall">
      <span class="f-sign"><b class=${shop.name.length > 13 ? 'long' : ''}>${shop.name}</b></span>
      <span class="f-bay">
        <span class="f-open">
          ${picture ? html`<img src=${picture} alt="" decoding="async" />` : html`<span class="f-inside"><${Icon} name=${typeIcon(shop.type)} /></span>`}
          <span class="f-shutter"></span>
        </span>
        <span class="f-awning"></span>
        ${owes && html`<span class="f-tag">${money(...inView(book.overdue, tenancy.currency, own ? null : view))}</span>`}
        ${!book && html`<span class="f-board">${t('st.forRent')}</span>`}
      </span>
    </span>
    <span class="f-step"></span>
  </span>`;
}

/** The same state in words, because colour alone is not enough. */
export function statusOf({ book, tenancy, shop, today, view }) {
  if (!book) return { tone: 'soft', icon: 'key', text: shop.price ? amount(...inView(shop.price, shop.currency, view)) : t('st.vacant') };
  if (book.state === 'late' && book.lateMonths) return { tone: 'late', icon: 'alert-triangle', text: t('st.late', { months: count(book.lateMonths, 'month') }) };
  if (book.state === 'late' || book.state === 'part') return { tone: book.state, icon: 'coins', text: t('st.left', { amount: money(...inView(book.overdue, tenancy.currency, view)) }) };
  if (book.state === 'today') return { tone: 'part', icon: 'calendar-due', text: t('st.today') };
  if (book.state === 'soon') return { tone: 'soft', icon: 'calendar', text: t('st.soon', { date: dateLabel(book.next.due) }) };
  const ahead = book.paidUntil && book.paidUntil > monthOf(today);
  return { tone: 'paid', icon: ahead ? 'checks' : 'check', text: ahead ? t('st.until', { month: monthLabel(book.paidUntil) }) : t('st.paid') };
}

export const Status = ({ status }) => html`<span class=${`status ${status.tone}`}><${Icon} name=${status.icon} />${status.text}</span>`;
