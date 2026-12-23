// Where the owner of the app is the tenant: what is due this month, and every place in one list.

import { html, useMemo } from '../../vendor/preact.js';
import { Icon, useApp } from './parts.js';
import { Row, Total, sharesOf, tableClass } from './home.js';
import { SaveButton } from './save-button.js';
import { joinTotals } from '../rate.js';
import { monthOf } from '../dates.js';
import { t, monthLabel } from '../i18n.js';

export function Renting() {
  const { model, today, view } = useApp();
  const rows = model.renting;
  const totals = joinTotals(model.rentingTotals, view);
  const shares = useMemo(() => sharesOf(rows, today, view), [rows, today, view]);
  const month = t('mine.rent', { month: monthLabel(monthOf(today)) });
  return html`<main id="main" class="home">
    <header class="page-head"><h1>${t('mine.title')}</h1><${SaveButton} /></header>
    ${totals.length > 0 && html`<section class="statement" aria-label=${month}>
      <header><h2>${month}</h2></header>
      <div class="totals">${totals.map((total) => html`<${Total} key=${total.currency} total=${total} shares=${shares.get(total.currency)} renting />`)}</div>
    </section>`}
    ${rows.length > 0 ? html`
      <div class="tools"><h2>${t('mine.places')}</h2><a class="btn primary slim" href="#/renting/new"><${Icon} name="plus" />${t('mine.new')}</a></div>
      <div class=${tableClass(rows, view)}>
        <p class="table-head" aria-hidden="true"><span></span><span>${t('mine.formName')}</span><span>${t('mine.formTenant')}</span><span>${t('form.price')}</span><span>${t('home.year')}</span><span>${t('mine.shopOwes')}</span><span></span></p>
        <ul>${rows.map((row) => html`<${Row} key=${row.shop.id} row=${row} today=${today} view=${view} />`)}</ul>
      </div>`
    : html`<section class="first">
        <span class="thumb"><${Icon} name="home-dollar" /></span>
        <h2>${t('mine.none')}</h2><p>${t('mine.noneBody')}</p>
        <a class="btn primary" href="#/renting/new"><${Icon} name="plus" />${t('mine.new')}</a>
      </section>`}
  </main>`;
}
