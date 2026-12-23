// Recording a payment: a big number, its own keypad, and what the tenant will still owe.

import { html, useState } from '../../vendor/preact.js';
import { Icon, Sheet, Field, AmountInput, DateInput, useApp, useBusy, toast } from './parts.js';
import { RateField, useRate } from './rate.js';
import { ledger, firstCurrency } from '../accounts.js';
import { OTHER, convert, countsFor } from '../rate.js';
import { newId } from '../records.js';
import { isDate, monthOf } from '../dates.js';
import { parseAmount, grouped } from '../format.js';
import { back } from '../router.js';
import { t, say, amount as money, monthLabel } from '../i18n.js';

function outcome(row, payments, today) {
  const { tenancy } = row;
  const book = ledger(tenancy, payments, today);
  if (book.owed) return { tone: 'late', icon: 'coins', text: say(row, 'pay.owes', { amount: money(book.owed, tenancy.currency) }) };
  if (book.paidUntil && book.paidUntil >= monthOf(today)) return { tone: 'paid', icon: 'checks', text: t('pay.until', { month: monthLabel(book.paidUntil) }) };
  return { tone: 'paid', icon: 'check', text: say(row, 'pay.clear') };
}

export function PaySheet({ row, paymentId }) {
  const { store, today } = useApp();
  const { shop, tenancy, payments, book } = row;
  const old = payments.find((p) => p.id === paymentId);
  // The account keeps its own currency. Money in the other one counts at the rate typed here.
  const settles = old ? old.currency ?? firstCurrency(tenancy) : tenancy.currency;
  const [paidIn, setPaidIn] = useState(old?.given?.currency ?? settles);
  const [amount, setAmount] = useState(old?.given?.amount ?? old?.amount ?? null);
  const rate = useRate(old?.given?.per100);
  const [date, setDate] = useState(old?.date ?? today);
  const [note, setNote] = useState(old?.note ?? '');
  const [error, setError] = useState(null);
  const [busy, run] = useBusy();
  const close = () => back(`/shop/${shop.id}`);

  const others = payments.filter((p) => p !== old);
  const swapped = paidIn !== settles;
  const targets = old ? [old.amount] : [book.owed, book.next?.rent ?? 0];
  const shown = (n, unit = paidIn) => (unit === settles || rate.per100 ? Math.round(convert(n, settles, unit, rate.per100)) : 0);
  const value = !amount ? null : !swapped ? amount : rate.per100 ? countsFor(amount, paidIn, settles, rate.per100, targets) : null;
  const swap = () => {
    const to = OTHER[paidIn];
    const same = targets.find((n) => n > 0 && shown(n) === amount);
    if (same) setAmount(shown(same, to) || null);
    setError(null);
    setPaidIn(to);
  };
  const zeros = paidIn === 'IQD' ? '000' : '00';
  const type = (key) => { setError(null); setAmount(key === 'back' ? parseAmount(String(amount ?? '').slice(0, -1)) : parseAmount(`${amount ?? ''}${key}`)); };
  const quick = old ? [] : [
    book.owed > 0 && [t('pay.all'), shown(book.owed)],
    book.next && [t('pay.month'), shown(book.next.rent)],
  ].filter(Boolean).filter(([, n], i, all) => n > 0 && all.findIndex(([, m]) => m === n) === i);

  const save = () => run(async () => {
    if (!amount) return setError(t('form.needAmount'));
    if (!value) return setError(t('rate.bad'));
    if (!isDate(date)) return setError(t('form.needDate'));
    await store.save([
      { type: 'payment', id: old?.id ?? newId(), patch: {
        tenancyId: tenancy.id, amount: value, currency: settles === firstCurrency(tenancy) ? undefined : settles, date, note: note.trim() || undefined,
        given: swapped ? { amount, currency: paidIn, per100: rate.per100 } : undefined,
      } },
      ...(swapped && date === today ? rate.changes() : []),
    ]);
    close();
    return toast(t('pay.saved'));
  });
  const remove = () => run(async () => {
    await store.remove('payment', old.id);
    close();
    toast(t('pay.deleted'), () => store.restore('payment', old.id));
  });
  const result = outcome(row, value ? [...others, { amount: value, currency: settles }] : others, today);

  return html`<${Sheet} title=${old ? t('pay.editTitle') : t('pay.title')} onClose=${close} class="pay" foot=${html`
      ${old && html`<button type="button" class="btn danger" onClick=${remove} disabled=${busy}><${Icon} name="trash" />${t('delete')}</button>`}
      <button type="button" class="btn primary grow" onClick=${save} disabled=${busy}><${Icon} name="check" />${t('pay.save')}</button>`}>
    <p class="pay-who">${tenancy.name || shop.name}${tenancy.name && html`<small>${shop.name}</small>`}</p>
    <div class="pay-amount"><${AmountInput} value=${amount} currency=${paidIn} onSwap=${swap} onValue=${(n) => { setError(null); setAmount(n); }}
      aria-label=${t('form.needAmount')} inputmode="none" placeholder="0" autofocus onKeyDown=${(event) => { if (event.key === 'Enter') save(); }} /></div>
    ${swapped && html`<${RateField} rate=${rate} />`}
    ${swapped && value > 0 && html`<p class="counts">${t('pay.counts', { amount: money(value, settles) })}</p>`}
    ${error ? html`<p class="field-error" role="alert"><${Icon} name="alert-triangle" />${error}</p>` : html`<p class=${`status ${result.tone}`} aria-live="polite"><${Icon} name=${result.icon} />${result.text}</p>`}
    ${quick.length > 0 && html`<div class="quick">${quick.map(([label, n]) => html`<button type="button" class="chip" aria-pressed=${amount === n} onClick=${() => { setError(null); setAmount(n); }}>${label} <b>${grouped(n)}</b></button>`)}</div>`}
    <div class="keys" dir="ltr">${['1', '2', '3', '4', '5', '6', '7', '8', '9', zeros, '0', 'back'].map((key) => html`
      <button type="button" key=${key} onClick=${() => type(key)} aria-label=${key === 'back' ? t('delete') : key}>${key === 'back' ? html`<${Icon} name="backspace" />` : key}</button>`)}</div>
    <div class="pair">
      <${Field} label=${t('pay.date')}><${DateInput} value=${date} max=${today} onValue=${setDate} /><//>
      <${Field} label=${t('pay.note')} optional><input type="text" maxlength="120" value=${note} onInput=${(event) => setNote(event.target.value)} /><//>
    </div>
  <//>`;
}
