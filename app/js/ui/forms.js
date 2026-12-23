// Adding and editing shops and tenants, changing the rent, and a tenant moving out.

import { html, useState } from '../../vendor/preact.js';
import { Icon, Sheet, Field, AmountInput, DateInput, Choice, useApp, useBusy, toast } from './parts.js';
import { TYPES } from './shop-bits.js';
import { CURRENCIES, PriceFields, usePrice } from './rate.js';
import { ledger, newRent, rentFor } from '../accounts.js';
import { convert } from '../rate.js';
import { newId } from '../records.js';
import { addMonths, monthOf, dayOf, isDate, dateInMonth } from '../dates.js';
import { waNumber, latinDigits } from '../format.js';
import { typesOf } from '../model.js';
import { go, back, replace } from '../router.js';
import { t, say, amount as money, monthLabel, monthDigits, languages, lang } from '../i18n.js';

const text = (set) => (event) => set(event.target.value);

// The shop's own details

export function useShopFields(shop) {
  const [name, setName] = useState(shop?.name ?? '');
  const [type, setType] = useState(shop ? shop.type ?? 'other' : 'shop');
  const [area, setArea] = useState(shop?.area ?? '');
  const [notes, setNotes] = useState(shop?.notes ?? '');
  return {
    name, setName, type, setType, area, setArea, notes, setNotes,
    check: (row) => (name.trim() ? {} : { name: say(row, 'form.needName') }),
    patch: () => ({ name: name.trim(), type, area: area.trim() || undefined, notes: notes.trim() || undefined }),
  };
}

const FEW = 11;

/** The signs to choose a kind from: the common ones, and all of them after one press. */
function TypePicker({ value, onChange, row }) {
  const kinds = Object.entries(TYPES);
  const [all, setAll] = useState(false);
  const [few] = useState(() => { const first = kinds.slice(0, FEW); return first.some(([id]) => id === value) ? first : [...kinds.filter(([id]) => id === value), ...first.slice(0, -1)]; });
  return html`<fieldset class="types"><legend class="field-label">${say(row, 'form.type')}</legend><div>${(all ? kinds : few).map(([id, icon]) => html`
    <label key=${id}><input type="radio" name="type" checked=${value === id} onChange=${() => onChange(id)} /><span><${Icon} name=${icon} />${t(`type.${id}`)}</span></label>`)}
    ${!all && html`<button type="button" onClick=${() => setAll(true)}><span><${Icon} name="dots" />${t('form.moreTypes')}</span></button>`}</div></fieldset>`;
}

export const ShopFields = ({ f, errors, row }) => html`
  <${TypePicker} value=${f.type} onChange=${f.setType} row=${row} />
  <${Field} label=${say(row, 'form.name')} error=${errors.name}><input type="text" maxlength="60" value=${f.name} onInput=${text(f.setName)} /><//>
  <${Field} label=${t('form.area')} optional><input type="text" maxlength="60" value=${f.area} onInput=${text(f.setArea)} /><//>`;

// The tenant and how the account starts

function useTenantFields(tenancy, price, currency, today, renting = false) {
  const start = tenancy?.startDate ?? today;
  const [name, setName] = useState(tenancy?.name ?? '');
  const [phone, setPhone] = useState(tenancy?.phone ?? '');
  const [messageLang, setMessageLang] = useState(tenancy?.lang ?? lang());
  const [startDate, setStartDate] = useState(start);
  const [dueDay, setDueDay] = useState(String(tenancy?.dueDay ?? dayOf(start)));
  const [dueTouched, setDueTouched] = useState(Boolean(tenancy));
  const [mode, setMode] = useState(tenancy?.oldDebt ? 'owed' : 'paid');
  const [sum, setSum] = useState(tenancy?.oldDebt || null);
  const day = Number(latinDigits(dueDay));

  /**
   * "Paid so far" counts every month since the start date. "Still owes" takes the debt as given,
   * and counts month by month from the next due day, so nothing is charged twice.
   */
  const opening = () => {
    if (mode === 'paid') return { firstMonth: monthOf(startDate), oldDebt: 0 };
    const month = monthOf(today);
    const passed = dateInMonth(month, day) <= today;
    const from = monthOf(startDate) > month ? monthOf(startDate) : passed ? addMonths(month, 1) : month;
    return { firstMonth: from, oldDebt: sum ?? 0 };
  };

  return {
    name, setName, phone, setPhone, messageLang, setMessageLang, startDate, dueDay, mode, setMode, sum, setSum, currency,
    setStartDate: (value) => { setStartDate(value); if (!dueTouched && isDate(value)) setDueDay(String(dayOf(value))); },
    setDueDay: (value) => { setDueTouched(true); setDueDay(value); },
    check() {
      const errors = {};
      if (!name.trim() && !renting) errors.tenant = t('form.needTenant');
      if (phone.trim() && !waNumber(phone)) errors.phone = t('form.badPhone');
      if (!isDate(startDate)) errors.start = t('form.needDate');
      if (!(day >= 1 && day <= 31)) errors.due = t('form.needDay');
      return errors;
    },
    patch: () => ({ name: name.trim(), phone: latinDigits(phone).trim() || undefined, lang: messageLang, startDate, dueDay: day }),
    opening,
    /** What the numbers typed so far add up to, in one sentence. */
    sentence() {
      if (!price || !isDate(startDate) || !(day >= 1 && day <= 31)) return null;
      const { firstMonth, oldDebt } = opening();
      if (mode === 'owed') return t('form.calcOld', { left: money(sum ?? 0, currency), month: monthLabel(firstMonth) });
      const draft = { startDate, dueDay: day, firstMonth, oldDebt, rents: [{ from: firstMonth, amount: price }] };
      const book = ledger(draft, sum ? [{ amount: sum }] : [], today);
      const total = money(book.months.filter((m) => m.due <= today).reduce((n, m) => n + m.rent, 0), currency);
      if (book.owed) return say({ renting }, 'form.calcOwes', { total, left: money(book.owed, currency) });
      if (book.paidUntil > monthOf(today)) return t('form.calcAhead', { month: monthLabel(book.paidUntil) });
      return say({ renting }, 'form.calcClear', { total });
    },
  };
}

/** In `row.renting` the person on the other side is the owner of the place, who gets no reminders. */
const TenantFields = ({ f, errors, fresh, row }) => {
  const sentence = fresh && f.sentence();
  return html`
    <${Field} label=${say(row, 'form.tenant')} optional=${row?.renting} error=${errors.tenant}><input type="text" maxlength="60" value=${f.name} onInput=${text(f.setName)} /><//>
    <${Field} label=${t('form.phone')} optional hint=${!row?.renting && t('form.phoneHint')} error=${errors.phone}><input type="tel" dir="ltr" maxlength="20" placeholder="0750 000 0000" value=${f.phone} onInput=${text(f.setPhone)} /><//>
    <div class="pair">
      <${Field} label=${t('form.start')} error=${errors.start}><${DateInput} value=${f.startDate} onValue=${f.setStartDate} /><//>
      <${Field} label=${t('form.dueDay')} error=${errors.due}><input type="text" inputmode="numeric" dir="ltr" maxlength="2" value=${f.dueDay} onInput=${text(f.setDueDay)} /><//>
    </div>
    ${fresh && html`
      <${Choice} name="mode" hideLabel label=${t('form.paid')} value=${f.mode} onChange=${f.setMode} options=${[['paid', t('form.byPaid')], ['owed', t('form.byOwed')]]} />
      <${Field} label=${f.mode === 'paid' ? t('form.paid') : say(row, 'form.owed')}><${AmountInput} value=${f.sum} onValue=${f.setSum} currency=${f.currency} placeholder="0" /><//>
      ${sentence && html`<p class="calc" aria-live="polite"><${Icon} name="info-circle" />${sentence}</p>`}`}
    ${!row?.renting && html`<${Choice} name="message-lang" label=${t('form.lang')} value=${f.messageLang} onChange=${f.setMessageLang} options=${languages.map((l) => [l.id, l.name])} />`}`;
};

/** The records a new tenant needs: the tenancy, and one payment for whatever was paid before. */
function tenancyChanges(f, shopId, price, currency, today) {
  const id = newId();
  const { firstMonth, oldDebt } = f.opening();
  const changes = [{ type: 'tenancy', id, patch: { ...f.patch(), shopId, currency, firstMonth, oldDebt, rents: [{ from: firstMonth, amount: price }] } }];
  if (f.mode === 'paid' && f.sum) changes.push({ type: 'payment', id: newId(), patch: { tenancyId: id, amount: f.sum, date: today, opening: true } });
  return changes;
}

const SaveFoot = ({ onSave, busy, label }) => html`<button type="button" class="btn primary grow" onClick=${onSave} disabled=${busy}><${Icon} name="check" />${label ?? t('save')}</button>`;

/** Moves to the first field with a problem, so it is never hidden above or below the screen. */
const showErrors = (setErrors, errors) => {
  setErrors(errors);
  if (!Object.keys(errors).length) return false;
  setTimeout(() => document.querySelector('.sheet .bad input')?.focus());
  return true;
};

export function NewShop() {
  const { store, today } = useApp();
  const shop = useShopFields();
  const [price, setPrice] = useState(null);
  const [currency, setCurrency] = useState('IQD');
  const [rented, setRented] = useState('yes');
  const tenant = useTenantFields(null, price, currency, today);
  const [errors, setErrors] = useState({});
  const [busy, run] = useBusy();

  const save = () => run(async () => {
    const wrong = { ...shop.check(), ...(price ? {} : { price: t('form.needPrice') }), ...(rented === 'yes' ? tenant.check() : {}) };
    if (showErrors(setErrors, wrong)) return;
    const id = newId();
    await store.save([
      { type: 'shop', id, patch: { ...shop.patch(), price, currency } },
      ...(rented === 'yes' ? tenancyChanges(tenant, id, price, currency, today) : []),
    ]);
    replace(`/shop/${id}`);
    toast(t('form.saved'));
  });

  return html`<${Sheet} title=${t('form.newShop')} onClose=${() => back('/')} class="tall" foot=${html`<${SaveFoot} onSave=${save} busy=${busy} />`}>
    <${ShopFields} f=${shop} errors=${errors} />
    <div class="pair price">
      <${Field} label=${t('form.price')} error=${errors.price}><${AmountInput} value=${price} onValue=${setPrice} currency=${currency} /><//>
      <${Choice} name="currency" label=${t('form.currency')} value=${currency} onChange=${setCurrency} options=${CURRENCIES()} />
    </div>
    <${Choice} name="rented" hideLabel label=${t('form.rented')} value=${rented} onChange=${setRented} options=${[['yes', t('form.rented'), 'user'], ['no', t('form.vacant'), 'key']]} />
    ${rented === 'yes' && html`<${TenantFields} f=${tenant} errors=${errors} fresh />`}
    <${Field} label=${t('form.notes')} optional><textarea rows="2" maxlength="500" value=${shop.notes} onInput=${text(shop.setNotes)}></textarea><//>
  <//>`;
}

export function EditShop({ row }) {
  const { store, today } = useApp();
  const { tenancy } = row;
  const shop = useShopFields(row.shop);
  const price = usePrice({ base: row.shop.price ?? null, currency: row.shop.currency });
  const [currency, setCurrency] = useState(tenancy?.currency);
  const [debt, setDebt] = useState(tenancy?.oldDebt || null);
  const tenant = useTenantFields(tenancy, null, currency, today);
  const [errors, setErrors] = useState({});
  const [busy, run] = useBusy();
  const close = () => back(`/shop/${row.shop.id}`);

  const save = () => run(async () => {
    const wrong = { ...shop.check(), ...(tenancy ? tenant.check() : price.value ? {} : { price: t('form.needPrice') }) };
    if (showErrors(setErrors, wrong)) return;
    const changes = [{ type: 'shop', id: row.shop.id, patch: { ...shop.patch(), ...(tenancy ? { currency } : { price: price.value, currency: price.currency }) } }];
    if (price.moved) changes.push(...price.rate.changes());
    if (tenancy) {
      // With no old debt, the account starts with the month the rent started.
      const started = !tenancy.oldDebt && tenant.startDate !== tenancy.startDate;
      changes.push({ type: 'tenancy', id: tenancy.id, patch: { ...tenant.patch(), currency, ...(tenancy.oldDebt ? { oldDebt: debt ?? 0 } : {}), ...(started ? { firstMonth: monthOf(tenant.startDate) } : {}) } });
    }
    await store.save(changes);
    close();
    toast(t('form.saved'));
  });

  return html`<${Sheet} title=${t('form.editShop')} onClose=${close} class="tall" foot=${html`<${SaveFoot} onSave=${save} busy=${busy} />`}>
    <${ShopFields} f=${shop} errors=${errors} />
    ${!tenancy && html`<${PriceFields} price=${price} label=${t('form.price')} error=${errors.price} />`}
    ${tenancy && html`<${TenantFields} f=${tenant} errors=${errors} />`}
    ${tenancy?.oldDebt > 0 && html`<${Field} label=${t('form.owed')}><${AmountInput} value=${debt} onValue=${setDebt} currency=${tenancy.was ?? currency} /><//>`}
    ${tenancy && !tenancy.was && html`<${Choice} name="currency" label=${t('form.currency')} value=${currency} onChange=${setCurrency} options=${CURRENCIES()} />
      ${currency !== tenancy.currency && html`<p class="calc"><${Icon} name="info-circle" />${t('form.relabel')}</p>`}`}
    <${Field} label=${t('form.notes')} optional><textarea rows="2" maxlength="500" value=${shop.notes} onInput=${text(shop.setNotes)}></textarea><//>
  <//>`;
}

/** A place the owner rents from somebody else: the same questions, with the account the other way round. */
const RENTING = { renting: true };
const ownerPatch = (tenant) => { const { name, lang: _, ...rest } = tenant.patch(); return { ...rest, owner: name || undefined }; };

export function NewPlace() {
  const { store, today } = useApp();
  const place = useShopFields();
  const [price, setPrice] = useState(null);
  const [currency, setCurrency] = useState('IQD');
  const owner = useTenantFields(null, price, currency, today, true);
  const [errors, setErrors] = useState({});
  const [busy, run] = useBusy();
  const save = () => run(async () => {
    if (showErrors(setErrors, { ...place.check(RENTING), ...(price ? {} : { price: t('form.needPrice') }), ...owner.check() })) return;
    const id = newId();
    const { firstMonth, oldDebt } = owner.opening();
    await store.save([
      { type: 'place', id, patch: { ...place.patch(), ...ownerPatch(owner), price, currency, firstMonth, oldDebt, rents: [{ from: firstMonth, amount: price }] } },
      ...(owner.mode === 'paid' && owner.sum ? [{ type: 'payment', id: newId(), patch: { tenancyId: id, amount: owner.sum, date: today, opening: true } }] : []),
    ]);
    replace(`/shop/${id}`);
    toast(t('form.saved'));
  });
  return html`<${Sheet} title=${t('mine.new')} onClose=${() => back('/renting')} class="tall" foot=${html`<${SaveFoot} onSave=${save} busy=${busy} />`}>
    <${ShopFields} f=${place} errors=${errors} row=${RENTING} />
    <div class="pair price">
      <${Field} label=${t('form.price')} error=${errors.price}><${AmountInput} value=${price} onValue=${setPrice} currency=${currency} /><//>
      <${Choice} name="currency" label=${t('form.currency')} value=${currency} onChange=${setCurrency} options=${CURRENCIES()} />
    </div>
    <${TenantFields} f=${owner} errors=${errors} row=${RENTING} fresh />
    <${Field} label=${t('form.notes')} optional><textarea rows="2" maxlength="500" value=${place.notes} onInput=${text(place.setNotes)}></textarea><//>
  <//>`;
}

export function EditPlace({ row }) {
  const { store, today } = useApp();
  const { tenancy } = row;
  const place = useShopFields(row.shop);
  const [currency, setCurrency] = useState(tenancy.currency);
  const [debt, setDebt] = useState(tenancy.oldDebt || null);
  const owner = useTenantFields(tenancy, null, currency, today, true);
  const [errors, setErrors] = useState({});
  const [busy, run] = useBusy();
  const close = () => back(`/shop/${row.shop.id}`);
  const save = () => run(async () => {
    if (showErrors(setErrors, { ...place.check(RENTING), ...owner.check() })) return;
    const started = !tenancy.oldDebt && owner.startDate !== tenancy.startDate;
    await store.save([{ type: 'place', id: row.shop.id, patch: {
      ...place.patch(), ...ownerPatch(owner), currency, ...(tenancy.oldDebt ? { oldDebt: debt ?? 0 } : {}), ...(started ? { firstMonth: monthOf(owner.startDate) } : {}),
    } }]);
    close();
    toast(t('form.saved'));
  });
  return html`<${Sheet} title=${t('form.editShop')} onClose=${close} class="tall" foot=${html`<${SaveFoot} onSave=${save} busy=${busy} />`}>
    <${ShopFields} f=${place} errors=${errors} row=${RENTING} />
    <${TenantFields} f=${owner} errors=${errors} row=${RENTING} />
    ${tenancy.oldDebt > 0 && html`<${Field} label=${t('mine.formOwed')}><${AmountInput} value=${debt} onValue=${setDebt} currency=${tenancy.was ?? currency} /><//>`}
    ${!tenancy.was && html`<${Choice} name="currency" label=${t('form.currency')} value=${currency} onChange=${setCurrency} options=${CURRENCIES()} />
      ${currency !== tenancy.currency && html`<p class="calc"><${Icon} name="info-circle" />${t('form.relabel')}</p>`}`}
    <${Field} label=${t('form.notes')} optional><textarea rows="2" maxlength="500" value=${place.notes} onInput=${text(place.setNotes)}></textarea><//>
  <//>`;
}

export function NewTenant({ row }) {
  const { store, today } = useApp();
  const { shop } = row;
  const price = usePrice({ base: shop.price || null, currency: shop.currency });
  const tenant = useTenantFields(null, price.value, price.currency, today);
  const [errors, setErrors] = useState({});
  const [busy, run] = useBusy();
  const close = () => back(`/shop/${shop.id}`);
  const save = () => run(async () => {
    if (showErrors(setErrors, { ...(price.value ? {} : { price: t('form.needPrice') }), ...tenant.check() })) return;
    await store.save([
      { type: 'shop', id: shop.id, patch: { price: price.value, currency: price.currency } },
      ...tenancyChanges(tenant, shop.id, price.value, price.currency, today),
      ...(price.moved ? price.rate.changes() : []),
    ]);
    close();
    toast(t('form.saved'));
  });
  return html`<${Sheet} title=${t('form.newTenant')} onClose=${close} class="tall" foot=${html`<${SaveFoot} onSave=${save} busy=${busy} />`}>
    <${PriceFields} price=${price} label=${t('form.price')} error=${errors.price} />
    <${TenantFields} f=${tenant} errors=${errors} fresh />
  <//>`;
}

const MonthSelect = ({ from, to, value, onChange }) => {
  const months = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) months.push(m);
  return html`<select value=${value} onChange=${(event) => onChange(event.target.value)}>${months.map((m) => html`<option value=${m} selected=${m === value}>${monthDigits(m)}</option>`)}</select>`;
};

export function ChangePrice({ row }) {
  const { store, today } = useApp();
  const { shop, tenancy, book } = row;
  const next = addMonths(monthOf(today), 1);
  const [from, setFrom] = useState(next > tenancy.firstMonth ? next : tenancy.firstMonth);
  const now = rentFor(tenancy, monthOf(today));
  const price = usePrice({ base: now, currency: tenancy.currency, start: null });
  const { per100 } = price.rate;
  const [error, setError] = useState(null);
  const [busy, run] = useBusy();
  const close = () => back(`/shop/${shop.id}`);
  const save = () => run(async () => {
    if (price.moved && !per100) { setError(t('rate.bad')); return; }
    if (!price.value) { setError(t('form.needPrice')); return; }
    await store.save([
      { type: typesOf(row).tenancy, id: tenancy.id, patch: newRent(tenancy, from, price.value, price.currency, per100) },
      { type: typesOf(row).shop, id: shop.id, patch: { price: price.value, currency: price.currency } },
      ...(price.moved ? price.rate.changes() : []),
    ]);
    close();
    toast(t('form.saved'));
  });
  return html`<${Sheet} title=${t('price.title')} onClose=${close} foot=${html`<${SaveFoot} onSave=${save} busy=${busy} />`}>
    <p class="quiet">${t('shop.monthly', { amount: money(now, tenancy.currency) })}</p>
    <${PriceFields} price=${{ ...price, setValue: (n) => { setError(null); price.setValue(n); } }} label=${t('price.new')} error=${error} autofocus />
    <${Field} label=${t('price.from')} hint=${t('price.note')}><${MonthSelect} from=${tenancy.firstMonth} to=${addMonths(next, 11)} value=${from} onChange=${setFrom} /><//>
    ${price.moved && per100 && book.owed > 0 && html`<p class="calc"><${Icon} name="info-circle" />${say(row, 'price.debt', { from: money(book.owed, tenancy.currency), to: money(convert(book.owed, tenancy.currency, price.currency, per100), price.currency) })}</p>`}
  <//>`;
}

export function TenantLeft({ row }) {
  const { store, today } = useApp();
  const { shop, tenancy } = row;
  const thisMonth = monthOf(today);
  const [last, setLast] = useState(thisMonth > tenancy.firstMonth ? thisMonth : tenancy.firstMonth);
  const [busy, run] = useBusy();
  const id = tenancy.id;
  const type = typesOf(row).tenancy;
  const save = () => run(async () => {
    await store.save([{ type, id, patch: { endMonth: last, leftOn: today } }]);
    back(`/shop/${shop.id}`);
    toast(say(row, 'leave.done'), () => store.save([{ type, id, patch: { endMonth: null, leftOn: null } }]));
  });
  return html`<${Sheet} title=${say(row, 'leave.title')} onClose=${() => back(`/shop/${shop.id}`)} foot=${html`<${SaveFoot} onSave=${save} busy=${busy} label=${t('leave.go')} />`}>
    <p class="pay-who">${tenancy.name || shop.name}${tenancy.name && html`<small>${shop.name}</small>`}</p>
    <${Field} label=${say(row, 'leave.last')} hint=${say(row, 'leave.note')}><${MonthSelect} from=${tenancy.firstMonth} to=${addMonths(thisMonth > tenancy.firstMonth ? thisMonth : tenancy.firstMonth, 2)} value=${last} onChange=${setLast} /><//>
  <//>`;
}
