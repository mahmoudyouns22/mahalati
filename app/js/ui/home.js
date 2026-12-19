// The street: this month's rent under the sky, then every shop.

import { html, useState, useMemo } from '../../vendor/preact.js';
import { Icon, useApp } from './parts.js';
import { Front, Status, statusOf } from './front.js';
import { SaveButton } from './save-button.js';
import { InstallCard } from './install.js';
import { EndingBar } from './gate.js';
import { RatePill } from './rate.js';
import { search } from '../model.js';
import { joinTotals } from '../rate.js';
import { grouped } from '../format.js';
import { monthOf } from '../dates.js';
import { t, amount, currencyName, monthLabel } from '../i18n.js';

const BULBS = 14;

/** A string of bulbs over the street. Each one lights when its share of the rent has come in. */
function Bulbs({ share }) {
  const lit = share >= 1 ? BULBS : Math.min(BULBS - 1, share > 0 ? Math.max(1, Math.round(share * BULBS)) : 0);
  return html`<svg class="bulbs" viewBox="0 0 360 46" aria-hidden="true">
    <path d="M0 6Q90 40 180 6Q270 40 360 6" />
    ${Array.from({ length: BULBS }, (_, i) => {
      const x = (i + 0.5) * (360 / BULBS);
      const along = (x % 180) / 180;
      const y = 6 + 68 * along * (1 - along);
      return html`<g class=${i < lit ? 'on' : ''} style=${{ '--i': i }} transform=${`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
        <circle class="halo" cy="10" r="12" /><path d="M-2 0h4v5h-4z" /><circle class="glass" cy="10" r="5.4" /></g>`;
    })}
  </svg>`;
}

/** The main currency gets the big number and the bulbs. A second one fits on one line under it. */
function Total({ total }) {
  const { currency, expected, received, older } = total;
  const left = Math.round(expected - received);
  return html`<div class="total">
    <p class="total-big"><b>${grouped(received)}</b> ${currencyName(currency)}</p>
    <p class="total-of">${expected ? t('home.received', { amount: amount(expected, currency) }) : t('home.noRent')}
      ${expected > 0 && html`<b class=${left ? '' : 'paid'}>${left ? t('home.left', { amount: grouped(left) }) : t('home.allIn')}</b>`}</p>
    ${expected > 0 && html`<${Bulbs} share=${received / expected} />`}
    ${older > 0 && html`<a class="late" href="#/late"><${Icon} name="alert-triangle" />${t('home.older', { amount: amount(older, currency) })}</a>`}
  </div>`;
}

/** The sky and the city behind it, shared by the first screens people see. */
export const Sky = ({ children, class: extra = '' }) => html`<div class=${`sky ${extra}`}>
  <span class="sky-orb"></span><span class="sky-city far"></span><span class="sky-city near"></span><span class="sky-city lights"></span>
  ${children}
</div>`;

const Plot = ({ row, today, view }) => html`<li>
  <a class="plot" href=${`#/shop/${row.shop.id}`} data-shop=${row.shop.id}>
    <${Front} row=${row} />
    <span class="plot-text">
      <b>${row.tenancy?.name ?? t('st.vacant')}</b>
      <${Status} status=${statusOf({ ...row, today, view })} />
    </span>
  </a>
</li>`;

export function Home({ fee }) {
  const { model, today, view } = useApp();
  const [text, setText] = useState('');
  const [filter, setFilter] = useState('all');
  const { rows, vacant } = model;
  const totals = joinTotals(model.totals, view);
  const lateRows = rows.filter((r) => r.book?.overdue > 0).length;
  const found = useMemo(() => search(rows, text, filter), [rows, text, filter]);
  const filters = [['all', t('filter.all'), rows.length], ['late', t('filter.late'), lateRows], ['vacant', t('filter.vacant'), vacant]];

  return html`<main id="main" class="home">
    <${Sky}>
      <div class="sky-bar"><h1>${t('app.name')}</h1><${SaveButton} /></div>
      ${totals.length > 0 && html`<section class="totals" aria-label=${t('home.rent', { month: monthLabel(monthOf(today)) })}>
        <div class="totals-head"><h2>${t('home.rent', { month: monthLabel(monthOf(today)) })}</h2><${RatePill} /></div>
        <div class="totals-row">${totals.map((total) => html`<${Total} key=${total.currency} total=${total} />`)}</div>
      </section>`}
      ${!rows.length && html`<div class="intro"><h2>${t('wel.title')}</h2><p>${t('wel.body')}</p></div>`}
    <//>
    ${fee.state === 'ending' && html`<${EndingBar} daysLeft=${fee.daysLeft} />`}
    <${InstallCard} canHide />

    ${rows.length > 0 && html`<div class="tools">
      <label class="search"><span class="sr">${t('home.search')}</span><${Icon} name="search" />
        <input type="search" placeholder=${t('home.search')} value=${text} onInput=${(event) => setText(event.target.value)} /></label>
      <div class="chips" role="group">${filters.map(([id, label, n]) => html`
        <button type="button" class="chip" aria-pressed=${filter === id} onClick=${() => setFilter(id)}>${label} <small>${n}</small></button>`)}</div>
    </div>`}

    <ul class="street">
      ${found.map((row) => html`<${Plot} key=${row.shop.id} row=${row} today=${today} view=${view} />`)}
      ${!text && filter === 'all' && html`<li key="new"><a class="plot plot-new" href="#/new">
        <span class="lot"><span><${Icon} name="plus" /></span></span>
        <span class="plot-text"><b>${rows.length ? t('home.new') : t('wel.first')}</b></span>
      </a></li>`}
    </ul>
    ${rows.length > 0 && !found.length && html`<p class="nothing">${filter === 'late' && !text ? t('late.none') : t('home.none')}</p>`}
  </main>`;
}
