// The day's dollar rate: typing it, seeing every price through it, and prices that move with it.

import { html, useState } from '../../vendor/preact.js';
import { Icon, Sheet, Field, AmountInput, Choice, useApp, useBusy } from './parts.js';
import { readRate, convert } from '../rate.js';
import { grouped } from '../format.js';
import { t, amount, currencyName, dateLabel } from '../i18n.js';

export const CURRENCIES = () => [['IQD', currencyName('IQD')], ['USD', currencyName('USD')]];

/** What was typed, what it means, and the change to save when it is new. */
export function useRate(start) {
  const { store, today } = useApp();
  const saved = store.get('setting', 'rate');
  const [typed, setTyped] = useState(start ?? saved?.per100 ?? null);
  const per100 = readRate(typed);
  return {
    typed, setTyped, per100, saved,
    stale: !start && saved && per100 === saved.per100 && saved.date !== today ? saved.date : null,
    changes: () => (per100 && per100 !== saved?.per100 ? [{ type: 'setting', id: 'rate', patch: { per100, date: today } }] : []),
    confirm: () => (per100 ? [{ type: 'setting', id: 'rate', patch: { per100, date: today } }] : []),
  };
}

export function RateField({ rate, error, ...rest }) {
  const hint = rate.per100 && `${t('rate.one', { amount: amount(rate.per100 / 100, 'IQD') })}${rate.stale ? `. ${t('rate.day', { date: dateLabel(rate.stale) })}` : ''}`;
  return html`<${Field} label=${t('rate.ask')} hint=${hint} error=${error}><${AmountInput} value=${rate.typed} onValue=${rate.setTyped} currency="IQD" ...${rest} /><//>`;
}

/** On the first screen: the rate in use, and the way to change it or see everything in one currency. */
export function RatePill() {
  const { store } = useApp();
  const rate = store.get('setting', 'rate');
  return html`<a class="rate" href="#/rate"><${Icon} name="arrows-exchange" />${rate ? html`<span>${t('rate.pill')} = <b>${grouped(rate.per100)}</b></span>` : t('rate.title')}</a>`;
}

export function RateSheet({ onClose }) {
  const { store, view } = useApp();
  const rate = useRate();
  const [show, setShow] = useState(view?.to ?? 'own');
  const [error, setError] = useState(null);
  const [busy, run] = useBusy();
  const save = () => run(async () => {
    if (!rate.per100) return setError(t('rate.bad'));
    await store.save(rate.confirm());
    await store.setMeta('showIn', show === 'own' ? null : show);
    return onClose();
  });
  return html`<${Sheet} title=${t('rate.title')} onClose=${onClose} foot=${html`<button type="button" class="btn primary grow" onClick=${save} disabled=${busy}><${Icon} name="check" />${t('save')}</button>`}>
    <${RateField} rate=${{ ...rate, setTyped: (n) => { setError(null); rate.setTyped(n); } }} error=${error} autofocus onKeyDown=${(event) => { if (event.key === 'Enter') save(); }} />
    <${Choice} name="show" label=${t('rate.show')} value=${show} onChange=${setShow} options=${[['own', t('rate.own')], ...CURRENCIES()]} />
    <p class="quiet">${t('rate.note')}</p>
  <//>`;
}

/**
 * A price that can move to the other currency. `base` is what it is now. Once moved, it follows the
 * rate until it is typed over by hand.
 */
export function usePrice({ base, currency, start = base }) {
  const rate = useRate();
  const [typed, setTyped] = useState(undefined);
  const [now, setNow] = useState(currency);
  const moved = Boolean(base) && now !== currency;
  const followed = moved ? (rate.per100 ? Math.round(convert(base, currency, now, rate.per100)) : null) : start;
  return {
    value: typed === undefined ? followed : typed,
    setValue: setTyped,
    currency: now,
    setCurrency: (to) => { setNow(to); if (base) setTyped(undefined); },
    moved, rate,
  };
}

export const PriceFields = ({ price, label, error, ...rest }) => html`
  <div class="pair price">
    <${Field} label=${label} error=${error}><${AmountInput} value=${price.value ?? null} onValue=${price.setValue} currency=${price.currency} ...${rest} /><//>
    <${Choice} name="currency" label=${t('form.currency')} value=${price.currency} onChange=${price.setCurrency} options=${CURRENCIES()} />
  </div>
  ${price.moved && html`<${RateField} rate=${price.rate} />`}`;
