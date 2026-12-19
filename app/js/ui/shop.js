// One shop: its front, what the tenant owes, the months, payments, photos and place.

import { html, useState } from '../../vendor/preact.js';
import { Icon, IconButton, Menu, Sheet, useApp, useBusy, toast } from './parts.js';
import { Front, Status, statusOf } from './front.js';
import { Sky } from './home.js';
import { SaveButton } from './save-button.js';
import { PhotoStrip } from './photo-strip.js';
import { MiniMap } from './map.js';
import { go, back, replace } from '../router.js';
import { rentFor, dueDate, firstCurrency } from '../accounts.js';
import { OTHER, convert } from '../rate.js';
import { addMonths, monthOf, yearOf } from '../dates.js';
import { grouped } from '../format.js';
import { directionsLink } from '../geo.js';
import { waLink, reminderText } from '../whatsapp.js';
import { t, amount, currencyName, shortMonth, monthLabel, dateLabel, dayLabel } from '../i18n.js';

/** Opens the chat with the right words already in it, and remembers when the reminder went out. */
export function useReminder(row) {
  const { store } = useApp();
  const { tenancy, book } = row;
  const owes = book.owed > 0;
  return {
    href: waLink(tenancy.phone, owes ? reminderText(store, row) : ''),
    onClick: () => { if (owes) store.save([{ type: 'tenancy', id: tenancy.id, patch: { remindedAt: Date.now() } }]); },
  };
}

function Actions({ row }) {
  const { shop, tenancy } = row;
  const { href, onClick } = useReminder(row);
  return html`<div class="actions">
    <a class="btn gold" href=${`#/shop/${shop.id}/pay`}><${Icon} name="coins" />${t('act.pay')}</a>
    ${href
      ? html`<a class="btn wa" href=${href} target="_blank" rel="noopener" onClick=${onClick}><${Icon} name="brand-whatsapp" />${t('act.whatsapp')}</a>
          <a class="btn" href=${`tel:${tenancy.phone.replace(/[^\d+]/g, '')}`}><${Icon} name="phone" />${t('act.call')}</a>`
      : html`<a class="btn" href=${`#/shop/${shop.id}/edit`}><${Icon} name="brand-whatsapp" />${t('late.addPhone')}</a>`}
  </div>`;
}

/** The months as windows of one building: lit when paid, dark when not. */
function Months({ row, today }) {
  const { tenancy, book } = row;
  const thisYear = yearOf(today);
  const first = yearOf(tenancy.firstMonth);
  const last = Math.max(thisYear, yearOf(book.months.at(-1)?.month ?? today));
  const [year, setYear] = useState(Math.max(first, Math.min(last, thisYear)));
  const known = new Map(book.months.map((m) => [m.month, m]));
  const panes = Array.from({ length: 12 }, (_, i) => {
    const month = addMonths(`${year}-01`, i);
    const outside = month < tenancy.firstMonth || (tenancy.endMonth && month > tenancy.endMonth);
    return known.get(month) ?? { month, state: outside ? 'none' : 'next', rent: outside ? 0 : rentFor(tenancy, month), due: dueDate(tenancy, month) };
  });
  const words = { paid: () => t('st.paid'), soon: (m) => t('st.soon', { date: dateLabel(m.due) }), next: (m) => t('st.soon', { date: dateLabel(m.due) }), today: () => t('st.today'), none: () => '' };
  return html`<section class="block">
    <header class="block-head"><h2>${t('shop.months')}</h2>
      ${first < last && html`<div class="years">
        <button type="button" class="icon-btn back" aria-label=${year - 1} disabled=${year <= first} onClick=${() => setYear(year - 1)}><${Icon} name="chevron-right" flip /></button>
        <b>${year}</b>
        <button type="button" class="icon-btn" aria-label=${year + 1} disabled=${year >= last} onClick=${() => setYear(year + 1)}><${Icon} name="chevron-right" flip /></button>
      </div>`}
      ${first === last && html`<b class="year">${year}</b>`}
    </header>
    <ul class="tower">${panes.map((m) => html`<li key=${m.month} class="pane" data-state=${m.state} aria-label=${`${monthLabel(m.month)} ${(words[m.state] ?? ((x) => t('st.left', { amount: grouped(x.left) })))(m)}`}>
      <span class="pane-glass">${m.state === 'paid' && html`<${Icon} name="check" />`}${(m.state === 'late' || m.state === 'part' || m.state === 'today') && html`<b>${grouped(m.left)}</b>`}</span>
      <small>${shortMonth(m.month)}</small>
    </li>`)}</ul>
  </section>`;
}

function Payments({ row }) {
  const { shop, tenancy, payments } = row;
  const [all, setAll] = useState(false);
  const shown = all ? payments : payments.slice(0, 5);
  return html`<section class="block">
    <header class="block-head"><h2>${t('shop.payments')}</h2></header>
    ${!payments.length && html`<p class="quiet">${t('pay.none')}</p>`}
    <ul class="list">${shown.map((p) => html`<li key=${p.id}>
      <a class="line" href=${`#/shop/${shop.id}/pay/${p.id}`}>
        <span class="line-text"><b>${p.opening ? t('pay.before') : dayLabel(p.date)}</b>${p.given && html`<small>${t('pay.given', { amount: amount(p.given.amount, p.given.currency), rate: grouped(p.given.per100) })}</small>`}${p.note && html`<small>${p.note}</small>`}</span>
        <span class="line-end money">${grouped(p.amount)} <small>${currencyName(p.currency ?? firstCurrency(tenancy))}</small></span>
      </a></li>`)}</ul>
    ${payments.length > shown.length && html`<button type="button" class="btn slim" onClick=${() => setAll(true)}>${t('shop.showAll')} (${payments.length})</button>`}
  </section>`;
}

function Place({ shop }) {
  return html`<section class="block">
    <header class="block-head"><h2>${t('shop.place')}</h2>${shop.geo && html`<a class="btn slim" href=${`#/shop/${shop.id}/place`}>${t('map.change')}</a>`}</header>
    ${shop.geo
      ? html`<${MiniMap} geo=${shop.geo} /><a class="btn" href=${directionsLink(shop.geo)} target="_blank" rel="noopener"><${Icon} name="navigation" />${t('map.go')}</a>`
      : html`<a class="btn" href=${`#/shop/${shop.id}/place`}><${Icon} name="map-pin-plus" />${t('map.set')}</a>`}
  </section>`;
}

const span = ({ firstMonth, endMonth }) => (endMonth && endMonth !== firstMonth ? `${monthLabel(firstMonth)} - ${monthLabel(endMonth)}` : monthLabel(firstMonth));

function Past({ row }) {
  if (!row.past.length) return null;
  return html`<section class="block">
    <header class="block-head"><h2>${t('shop.past')}</h2></header>
    <ul class="list">${row.past.map(({ tenancy, book }) => html`<li key=${tenancy.id}><a class="line" href=${`#/shop/${row.shop.id}/past/${tenancy.id}`}>
      <span class="line-text"><b>${tenancy.name}</b><small>${span(tenancy)}</small></span>
      <span class=${`line-end ${book.owed ? 'late' : 'paid'}`}>${book.owed ? t('st.left', { amount: amount(book.owed, tenancy.currency) }) : t('shop.clear')}</span>
    </a></li>`)}</ul>
  </section>`;
}

/** Someone who moved out: what they still owe, and a way to record it when they pay. */
export function PastTenant({ row, vacant }) {
  const { store } = useApp();
  const [busy, run] = useBusy();
  const { shop, tenancy, book, payments } = row;
  const { href, onClick } = useReminder(row);
  const close = () => back(`/shop/${shop.id}`);
  const moveBack = () => run(async () => {
    await store.save([{ type: 'tenancy', id: tenancy.id, patch: { endMonth: null, leftOn: null } }]);
    close();
  });
  return html`<${Sheet} title=${tenancy.name} onClose=${close}>
    <p class="quiet">${shop.name} (${span(tenancy)})</p>
    <p class=${`owes ${book.owed ? 'late' : 'paid'}`}>${book.owed ? html`<span>${t('shop.owes')}</span><b>${grouped(book.owed)}</b> ${currencyName(tenancy.currency)}` : html`<b class="words">${t('shop.clear')}</b>`}</p>
    <div class="actions">
      ${book.owed > 0 && html`<a class="btn gold" href=${`#/shop/${shop.id}/settle/${tenancy.id}`}><${Icon} name="coins" />${t('act.pay')}</a>`}
      ${href && html`<a class="btn wa" href=${href} target="_blank" rel="noopener" onClick=${onClick}><${Icon} name="brand-whatsapp" />${t('act.whatsapp')}</a>`}
      ${vacant && html`<button type="button" class="btn" onClick=${moveBack} disabled=${busy}><${Icon} name="restore" />${t('leave.back')}</button>`}
    </div>
    <${Payments} row=${{ shop, tenancy, payments }} />
  <//>`;
}

/** The same amount in the other currency, once the owner has typed a dollar rate. */
function Same({ n, currency }) {
  const rate = useApp().store.get('setting', 'rate');
  return rate && n > 0 ? html`<small class="same">${t('rate.same', { amount: amount(convert(n, currency, OTHER[currency], rate.per100), OTHER[currency]) })}</small>` : null;
}

export function Shop({ id }) {
  const { model, store, today } = useApp();
  const row = model.byId.get(id);
  if (!row) {
    return html`<main id="main" class="page"><header class="page-head"><${IconButton} icon="arrow-left" flip label=${t('back')} onClick=${() => back('/')} /><h1>${t('shop.gone')}</h1></header></main>`;
  }
  const { shop, tenancy, book } = row;
  const rent = tenancy && rentFor(tenancy, monthOf(today));
  const remove = async () => {
    await store.remove('shop', id);
    replace('/');
    toast(t('shop.deleted'), () => store.restore('shop', id));
  };
  const items = [
    { icon: 'pencil', text: t('shop.edit'), onClick: () => go(`/shop/${id}/edit`) },
    tenancy && { icon: 'coins', text: t('shop.price'), onClick: () => go(`/shop/${id}/price`) },
    tenancy && { icon: 'door-exit', text: t('shop.leave'), onClick: () => go(`/shop/${id}/leave`) },
    { icon: 'trash', text: t('shop.delete'), danger: true, onClick: remove },
  ].filter(Boolean);

  return html`<main id="main" class="shop">
    <div class="shop-side">
      <${Sky} class="shop-sky">
        <div class="sky-bar"><${IconButton} icon="arrow-left" flip label=${t('back')} onClick=${() => back('/')} /><span class="grow"></span><${SaveButton} /><${Menu} items=${items} /></div>
        <h1 class="sr">${shop.name}</h1>
        <${Front} row=${row} class="big" own />
      <//>
      <${PhotoStrip} row=${row} />
    </div>
    <div class="shop-main">
      ${tenancy ? html`
        <section class="account">
          <div class="who"><h2>${tenancy.name}</h2><${Status} status=${statusOf({ ...row, today })} /></div>
          <p class=${`owes ${book.owed ? (book.overdue ? 'late' : 'part') : 'paid'}`}>${book.owed
            ? html`<span>${t('shop.owes')}</span><b>${grouped(book.owed)}</b> ${currencyName(tenancy.currency)}<${Same} n=${book.owed} currency=${tenancy.currency} />`
            : html`<b class="words">${t('shop.clear')}</b>`}</p>
          ${book.oldDebtLeft > 0 && html`<p class="quiet">${t('shop.oldDebt', { amount: amount(book.oldDebtLeft, tenancy.currency) })}</p>`}
          <${Actions} row=${row} />
          <ul class="facts">
            <li><${Icon} name="coins" /><span>${t('shop.monthly', { amount: amount(rent, tenancy.currency) })} <${Same} n=${rent} currency=${tenancy.currency} /></span></li>
            <li><${Icon} name="calendar" />${t('shop.dueDay', { day: tenancy.dueDay })}</li>
            <li><${Icon} name="clipboard-check" />${t('shop.since', { date: dateLabel(tenancy.startDate) })}</li>
            ${shop.area && html`<li><${Icon} name="map-pin" />${shop.area}</li>`}
            ${tenancy.phone && html`<li><${Icon} name="phone" /><span dir="ltr">${tenancy.phone}</span></li>`}
          </ul>
          ${(tenancy.notes || shop.notes) && html`<p class="note">${[tenancy.notes, shop.notes].filter(Boolean).join('\n')}</p>`}
        </section>
        <${Months} key=${tenancy.id} row=${row} today=${today} />
        <${Payments} row=${row} />`
      : html`
        <section class="account">
          <div class="who"><h2>${t('shop.empty')}</h2>${shop.price > 0 && html`<p class="quiet">${t('shop.monthly', { amount: amount(shop.price, shop.currency) })} <${Same} n=${shop.price} currency=${shop.currency} /></p>`}</div>
          <div class="actions"><a class="btn gold" href=${`#/shop/${id}/rent`}><${Icon} name="key" />${t('shop.rent')}</a></div>
          ${shop.area && html`<ul class="facts"><li><${Icon} name="map-pin" />${shop.area}</li></ul>`}
          ${shop.notes && html`<p class="note">${shop.notes}</p>`}
        </section>`}
      <${Place} shop=${shop} />
      <${Past} row=${row} />
    </div>
  </main>`;
}
