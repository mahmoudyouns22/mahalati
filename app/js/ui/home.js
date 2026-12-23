// The first screen: this month's rent, then every shop in one list.

import { html, useState, useMemo } from '../../vendor/preact.js';
import { Icon, useApp } from './parts.js';
import { Status, Thumb, Year, statusOf } from './shop-bits.js';
import { SaveButton } from './save-button.js';
import { InstallCard } from './install.js';
import { EndingBar } from './gate.js';
import { RatePill } from './rate.js';
import { search } from '../model.js';
import { inView, joinTotals } from '../rate.js';
import { rentFor } from '../accounts.js';
import { grouped } from '../format.js';
import { monthOf } from '../dates.js';
import { t, say, amount, currencyName, monthLabel } from '../i18n.js';

/** This month's rent split by shop, in the currency it is shown in: the paid ones first, then the part-paid. */
export function sharesOf(rows, today, view) {
  const month = monthOf(today);
  const shares = new Map();
  for (const row of rows) for (const { tenancy, book } of [...(row.tenancy ? [row] : []), ...row.past]) {
    const m = book.months.find((x) => x.month === month);
    if (!m?.rent) continue;
    const [rent, currency] = inView(m.rent, tenancy.currency, view);
    if (!shares.has(currency)) shares.set(currency, []);
    shares.get(currency).push({ id: tenancy.id, rent, paid: m.paid / m.rent });
  }
  for (const list of shares.values()) list.sort((a, b) => b.paid - a.paid || b.rent - a.rent);
  return shares;
}

/** One block for each shop, as wide as its rent and filled as far as it is paid. */
const Bar = ({ shares }) => html`<span class="shares" aria-hidden="true">${shares.map((s) => html`
  <i key=${s.id} style=${{ flexGrow: s.rent, '--done': `${s.paid * 100}%` }}></i>`)}</span>`;

export function Total({ total, shares, renting }) {
  const row = { renting };
  const { currency, expected, received, older } = total;
  const left = Math.round(expected - received);
  return html`<div class="total">
    <p class="total-big"><b>${grouped(received)}</b> ${currencyName(currency)}</p>
    <p class="total-of"><span>${expected ? say(row, 'home.received', { amount: amount(expected, currency) }) : t('home.noRent')}</span>
      ${expected > 0 && html`<b>${left ? t('home.left', { amount: grouped(left) }) : say(row, 'home.allIn')}</b>`}</p>
    ${shares && html`<${Bar} shares=${shares} />`}
    ${older > 0 && (renting ? html`<p class="older"><${Icon} name="alert-triangle" />${t('home.older', { amount: amount(older, currency) })}</p>` : html`<a class="older" href="#/late"><${Icon} name="alert-triangle" />${t('home.older', { amount: amount(older, currency) })}<${Icon} name="chevron-right" flip /></a>`)}
  </div>`;
}

/** Millions beside a name are too wide for a phone, so then every amount of the list goes under its name. */
export const tableClass = (rows, view) => (rows.some(({ shop, tenancy, book }) => (book
  ? inView(book.owed, tenancy.currency, view) : inView(shop.price ?? 0, shop.currency, view))[0] >= 1e6) ? 'table roomy' : 'table');

export function Row({ row, today, view }) {
  const { shop, tenancy, book } = row;
  const status = statusOf({ ...row, today, view }, true);
  const [rent, currency] = inView(tenancy ? rentFor(tenancy, monthOf(today)) : shop.price ?? 0, tenancy?.currency ?? shop.currency, view);
  const [owed, owedIn] = book ? inView(book.owed, tenancy.currency, view) : [0];
  return html`<li><a class="row" href=${`#/shop/${shop.id}`} data-shop=${shop.id}>
    <${Thumb} row=${row} />
    <span class="row-shop"><b>${shop.name}</b>${tenancy?.name && html`<small class="narrow">${tenancy.name}</small>`}${shop.area && html`<small class=${tenancy?.name ? 'wide' : ''}>${shop.area}</small>`}</span>
    <span class="row-tenant wide">${tenancy ? html`<span>${tenancy.name}</span>${tenancy.phone && html`<small dir="ltr">${tenancy.phone}</small>`}` : html`<small>${t('st.vacant')}</small>`}</span>
    <span class="row-rent wide">${rent > 0 && html`${grouped(rent)} <small>${currencyName(currency)}</small>`}</span>
    <${Year} book=${book} today=${today} />
    <span class="row-owes">
      ${owed > 0 && html`<b class=${status.tone}>${grouped(owed)} <small>${currencyName(owedIn)}</small></b>`}
      ${!book && rent > 0 && html`<b class="narrow">${grouped(rent)} <small>${currencyName(currency)}</small></b>`}
      <${Status} status=${status} />
    </span>
    <span class="row-go wide"><${Icon} name="chevron-right" flip /></span>
  </a></li>`;
}

export function Home({ fee }) {
  const { model, today, view, store, saver } = useApp();
  const [text, setText] = useState('');
  const [filter, setFilter] = useState('all');
  const { rows, vacant } = model;
  const totals = joinTotals(model.totals, view);
  const shares = useMemo(() => sharesOf(rows, today, view), [rows, today, view]);
  const lateRows = rows.filter((r) => r.book?.overdue > 0).length;
  const found = useMemo(() => search(rows, text, filter), [rows, text, filter]);
  const filters = [['all', t('filter.all'), rows.length], ['late', t('filter.late'), lateRows], ['vacant', t('filter.vacant'), vacant]];
  const month = t('home.rent', { month: monthLabel(monthOf(today)) });

  return html`<main id="main" class="home">
    <header class="page-head"><h1><img class="narrow" src="icons/icon.svg" alt="" width="34" height="34" />${t('app.name')}</h1><${SaveButton} /></header>
    ${fee.state === 'ending' && html`<${EndingBar} daysLeft=${fee.daysLeft} />`}
    ${totals.length > 0 && html`<section class="statement" aria-label=${month}>
      <header><h2>${month}</h2><${RatePill} /></header>
      <div class="totals">${totals.map((total) => html`<${Total} key=${total.currency} total=${total} shares=${shares.get(total.currency)} />`)}</div>
    </section>`}
    <${InstallCard} canHide />

    ${rows.length > 0 ? html`
      <div class="tools">
        <h2>${t('tab.shops')}</h2>
        <label class="search"><span class="sr">${t('home.search')}</span><${Icon} name="search" />
          <input type="search" placeholder=${t('home.search')} value=${text} onInput=${(event) => setText(event.target.value)} /></label>
        <div class="filters" role="group">${filters.map(([id, label, n]) => html`
          <button type="button" aria-pressed=${filter === id} onClick=${() => setFilter(id)}>${label} <small>${n}</small></button>`)}</div>
        <a class="btn primary slim" href="#/new"><${Icon} name="plus" />${t('home.new')}</a>
      </div>
      ${found.length > 0 ? html`<div class=${tableClass(rows, view)}>
        <p class="table-head" aria-hidden="true"><span></span><span>${t('form.name')}</span><span>${t('form.tenant')}</span><span>${t('form.price')}</span><span>${t('home.year')}</span><span>${t('shop.owes')}</span><span></span></p>
        <ul>${found.map((row) => html`<${Row} key=${row.shop.id} row=${row} today=${today} view=${view} />`)}</ul>
      </div>`
      : html`<p class="nothing">${filter === 'late' && !text ? t('late.none') : t('home.none')}</p>`}`
    : saver.busy && !store.meta.get('savedAt') ? html`<p class="joining nothing" role="status"><${Icon} name="loader-2" />${t('home.loading')}</p>`
    : html`<section class="first">
        <span class="thumb"><${Icon} name="building-store" /></span>
        <h2>${t('wel.title')}</h2><p>${t('wel.body')}</p>
        <a class="btn primary" href="#/new"><${Icon} name="plus" />${t('wel.first')}</a>
      </section>`}
  </main>`;
}
