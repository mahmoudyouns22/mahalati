// Everyone who is behind, each with a button that opens WhatsApp and the message already written.

import { html } from '../../vendor/preact.js';
import { Icon, useApp } from './parts.js';
import { typeIcon } from './front.js';
import { useReminder } from './shop.js';
import { SaveButton } from './save-button.js';
import { grouped } from '../format.js';
import { inView } from '../rate.js';
import { t, amount, currencyName, periodText, when } from '../i18n.js';

function Person({ row }) {
  const { store, view } = useApp();
  const { shop, tenancy, book, photos, gone } = row;
  const [owed, currency] = inView(book.overdue, tenancy.currency, view);
  const { href, onClick } = useReminder(row);
  const thumb = photos[0] && store.thumbs.get(photos[0].id)?.thumb;
  return html`<li class="person">
    <a class="person-shop" href=${gone ? `#/shop/${shop.id}/past/${tenancy.id}` : `#/shop/${shop.id}`}>
      <span class="person-photo">${thumb ? html`<img src=${thumb} alt="" loading="lazy" />` : html`<${Icon} name=${typeIcon(shop.type)} />`}</span>
      <span class="person-text"><b>${tenancy.name}</b><small>${shop.name}</small>${gone && html`<small>${t('late.gone')}</small>`}</span>
      <span class="person-owes"><b>${grouped(owed)}</b><small>${currencyName(currency)}</small></span>
    </a>
    <p class="person-why">${periodText(book)}${tenancy.remindedAt && html`<small><${Icon} name="checks" />${t('late.sent', { when: when(tenancy.remindedAt) })}</small>`}</p>
    ${href
      ? html`<a class=${tenancy.remindedAt ? 'btn wa again' : 'btn wa'} href=${href} target="_blank" rel="noopener" onClick=${onClick}><${Icon} name="brand-whatsapp" />${tenancy.remindedAt ? t('late.again') : t('late.send')}</a>`
      : !gone && html`<a class="btn" href=${`#/shop/${shop.id}/edit`}><${Icon} name="phone" />${t('late.addPhone')}</a>`}
  </li>`;
}

export function Late() {
  const { model, view } = useApp();
  const sums = new Map();
  for (const { tenancy, book } of model.late) {
    const [owed, currency] = inView(book.overdue, tenancy.currency, view);
    sums.set(currency, (sums.get(currency) ?? 0) + owed);
  }
  return html`<main id="main" class="page">
    <header class="page-head"><h1>${t('tab.late')}</h1><${SaveButton} /></header>
    ${model.late.length ? html`
      <p class="late-total">${[...sums].map(([currency, sum]) => html`<b>${t('late.total', { amount: amount(sum, currency) })}</b>`)}</p>
      <p class="quiet">${t('late.hint')}</p>
      <ul class="people">${model.late.map((row) => html`<${Person} key=${row.tenancy.id} row=${row} />`)}</ul>`
    : html`<div class="calm"><${Icon} name="checks" /><h2>${t('late.none')}</h2><p>${t('late.noneBody')}</p></div>`}
  </main>`;
}
