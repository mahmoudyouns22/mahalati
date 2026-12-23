// What stands for a shop anywhere in the app: its kind, its photo, its status in words, and its last year.

import { html } from '../../vendor/preact.js';
import { Icon, useApp } from './parts.js';
import { amount, count, dateLabel, monthLabel, t } from '../i18n.js';
import { money } from '../format.js';
import { inView } from '../rate.js';
import { addMonths, monthOf } from '../dates.js';

/** The first ones are always in sight when a place is added. The rest open with one press. */
export const TYPES = {
  shop: 'building-store', warehouse: 'building-warehouse', farm: 'tractor', blacksmith: 'hammer', feed: 'wheat', hall: 'building-pavilion',
  backhall: 'building-arch', land: 'fence', charcoal: 'campfire', thinner: 'flask', factory: 'building-factory-2',
  barber: 'scissors', market: 'basket', phones: 'device-mobile', restaurant: 'tools-kitchen-2',
  cafe: 'coffee', pharmacy: 'pill', clothes: 'shirt', bakery: 'bread', sweets: 'cake', gold: 'diamond',
  shoes: 'shoe', laundry: 'wash-machine', gym: 'barbell', workshop: 'tool', office: 'briefcase',
  garage: 'car-garage', carwash: 'car', fuel: 'gas-station', parking: 'parking', carpenter: 'wood', materials: 'wall', electric: 'bolt', furniture: 'armchair',
  butcher: 'meat', greengrocer: 'carrot', nursery: 'plant-2', tailor: 'needle-thread', books: 'book', clinic: 'stethoscope', school: 'school', hotel: 'bed',
  house: 'home', apartment: 'building-community', other: 'category',
};
/** Shops from before these kinds existed are all `other`. They keep the sign of a shop. */
export const typeIcon = (type) => (type === 'other' ? TYPES.shop : TYPES[type] ?? TYPES.shop);

/** The shop's main photo. Until one is taken, the sign of its kind stands in its place. */
export function Thumb({ row, class: extra = '' }) {
  const { store } = useApp();
  const picture = row.photos[0] && store.thumbs.get(row.photos[0].id)?.thumb;
  return html`<span class=${`thumb ${extra}`}>${picture ? html`<img src=${picture} alt="" decoding="async" />` : html`<${Icon} name=${typeIcon(row.shop.type)} />`}</span>`;
}

/** The state in words, because colour alone is not enough. `short` is for places that already show the amount. */
export function statusOf({ book, tenancy, shop, today, view }, short = false) {
  if (!book) return { tone: 'soft', icon: 'key', text: short || !shop.price ? t('st.vacant') : amount(...inView(shop.price, shop.currency, view)) };
  if (book.state === 'late' && book.lateMonths) return { tone: 'late', icon: 'alert-triangle', text: t('st.late', { months: count(book.lateMonths, 'month') }) };
  if (book.state === 'late' || book.state === 'part') {
    const text = !short ? t('st.left', { amount: money(...inView(book.overdue, tenancy.currency, view)) }) : book.state === 'late' ? t('st.old') : t('st.part');
    return { tone: book.state, icon: 'coins', text };
  }
  if (tenancy.leftOn && !tenancy.shopId) return { tone: 'soft', icon: 'door-exit', text: t('mine.left') };
  if (book.state === 'today') return { tone: 'part', icon: 'calendar-due', text: t('st.today') };
  if (book.state === 'soon') return { tone: 'soft', icon: 'calendar', text: t('st.soon', { date: dateLabel(book.next.due) }) };
  const ahead = book.paidUntil && book.paidUntil > monthOf(today);
  return { tone: 'paid', icon: ahead ? 'checks' : 'check', text: ahead ? t('st.until', { month: monthLabel(book.paidUntil) }) : t('st.paid') };
}

export const Status = ({ status }) => html`<span class=${`status ${status.tone}`}><${Icon} name=${status.icon} />${status.text}</span>`;

/** The last twelve months as twelve marks, oldest first. The status beside it says the same in words. */
export function Year({ book, today }) {
  const known = new Map(book?.months.map((m) => [m.month, m]));
  const now = monthOf(today);
  return html`<span class="marks" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => {
    const m = known.get(addMonths(now, i - 11));
    return html`<i data-state=${m?.state ?? 'none'} style=${m?.state === 'part' ? { '--done': `${Math.round((m.paid / m.rent) * 100)}%` } : undefined}></i>`;
  })}</span>`;
}
