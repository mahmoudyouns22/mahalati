// Everything that can stand in front of the app: the first visit, the code lock, and the yearly fee.

import { html, useState, useEffect, useRef } from '../../vendor/preact.js';
import { Icon, Sheet, Field, Choice, useApp, useBusy, toast, errorText } from './parts.js';
import { Connect } from './connect.js';
import { defaultRepo } from '../config.js';
import { readCode } from '../pairing.js';
import { pinMatches, waitAfter } from '../pin.js';
import { subscriptionState } from '../subscription.js';
import { latinDigits } from '../format.js';
import { waLink } from '../whatsapp.js';
import { daysBetween } from '../dates.js';
import { t, count, languages, lang } from '../i18n.js';

/** The dark side of every screen that comes before the app. Its pattern is a page of months, the same marks the app is built on. */
const Brand = ({ children }) => html`<div class="brand">
  <span class="brand-months" aria-hidden="true">${Array.from({ length: 96 }, (_, i) => html`<i class=${(i * 7 + (i >> 3) * 5) % 11 < 4 ? 'on' : ''}></i>`)}</span>
  ${children ?? html`<img src="icons/icon.svg" alt="" width="72" height="72" /><p><b>${t('app.name')}</b></p>`}
</div>`;

export function ChooseLanguage() {
  const { store } = useApp();
  return html`<main id="main" class="gate"><${Brand} />
    <div class="gate-body">${languages.map((l) => html`<button type="button" class="btn big-choice" lang=${l.id} onClick=${() => store.setMeta('lang', l.id)}>${l.name}</button>`)}</div></main>`;
}

/** The first screen on a new device. The app opens only once it is activated, which the seller's link does by itself. */
export function Activate({ invite }) {
  const { store } = useApp();
  const [open, setOpen] = useState(Boolean(invite));
  return html`<main id="main" class="gate">
    <${Brand} />
    <div class="gate-body">
      <h1>${open ? t('act.title') : t('wel.title')}</h1>
      ${open ? html`<${Connect} invite=${invite} />` : html`
        <p>${t('wel.body')}</p>
        <button type="button" class="btn primary" onClick=${() => setOpen(true)}><${Icon} name="key" />${t('act.title')}</button>
        <a class="btn" href=${`./?demo=${lang()}`}><${Icon} name="building-store" />${t('act.demo')}</a>
        <p class="quiet">${t('act.help')}</p>`}
      <${Choice} name="lang" class="gate-langs" hideLabel label=${t('set.language')} value=${lang()} onChange=${(id) => store.setMeta('lang', id)} options=${languages.map((l) => [l.id, l.name])} />
    </div></main>`;
}

export function Keypad({ onKey }) {
  return html`<div class="keys" dir="ltr">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'].map((key) => (key
    ? html`<button type="button" key=${key} aria-label=${key === 'back' ? t('delete') : key} onClick=${() => onKey(key)}>${key === 'back' ? html`<${Icon} name="backspace" />` : key}</button>`
    : html`<span></span>`))}</div>`;
}

/** Four dots that fill up, from the screen's keypad or a real keyboard. */
export function CodeEntry({ onCode, disabled }) {
  const [code, setCode] = useState('');
  const typed = useRef(''); // fast typing arrives before the screen redraws
  const type = (key) => {
    if (disabled || typed.current.length === 4) return;
    typed.current = key === 'back' ? typed.current.slice(0, -1) : typed.current + key;
    setCode(typed.current);
    if (typed.current.length === 4) { onCode(typed.current); setTimeout(() => { typed.current = ''; setCode(''); }, 250); }
  };
  useEffect(() => {
    const onKeyDown = (event) => {
      const digit = latinDigits(event.key);
      if (/^\d$/.test(digit)) type(digit); else if (event.key === 'Backspace') type('back');
    };
    addEventListener('keydown', onKeyDown);
    return () => removeEventListener('keydown', onKeyDown);
  });
  return html`<div class="code"><p class="dots" dir="ltr" aria-hidden="true">${[0, 1, 2, 3].map((i) => html`<span class=${i < code.length ? 'on' : ''}></span>`)}</p><${Keypad} onKey=${type} /></div>`;
}

export function PinGate({ onOpen }) {
  const { store, saver } = useApp();
  const [note, setNote] = useState(null);
  const [left, setLeft] = useState(0);
  const [forgot, setForgot] = useState(false);
  const [key, setKey] = useState('');
  const tries = store.meta.get('pinTries') ?? { wrong: 0, until: 0 };

  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil((tries.until - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [tries.until]);

  const check = async (code) => {
    if (await pinMatches(code, store.meta.get('pin'))) {
      if (tries.wrong) await store.setMeta('pinTries', null);
      onOpen();
      return;
    }
    const wrong = tries.wrong + 1;
    setNote(t('pin.wrong'));
    await store.setMeta('pinTries', { wrong, until: Date.now() + waitAfter(wrong) * 1000 });
  };
  const recover = async () => {
    if (!saver.link || readCode(key, defaultRepo())?.token !== saver.link.token) { setNote(t('pin.wrong')); return; }
    await store.setMeta('pin', null);
    await store.setMeta('pinTries', null);
    onOpen();
  };
  return html`<main id="main" class="gate pin-gate">
    <span class="gate-icon"><${Icon} name="lock" /></span>
    <h1>${t('pin.enter')}</h1>
    <p class="field-error" role="alert">${left > 0 ? t('pin.wait', { n: left }) : note}</p>
    ${forgot ? html`<div class="gate-body">
        <${Field} label=${t('con.code')} hint=${t('pin.forgotNote')}><input type="password" dir="ltr" autocomplete="off" value=${key} onInput=${(event) => setKey(event.target.value)} /><//>
        <button type="button" class="btn primary" onClick=${recover}><${Icon} name="lock-open" />${t('pin.open')}</button></div>`
      : html`<${CodeEntry} onCode=${check} disabled=${left > 0} />
        <button type="button" class="btn slim" onClick=${() => { setNote(null); setForgot(true); }}>${t('pin.forgot')}</button>`}
  </main>`;
}

// The yearly fee

function Seller({ phone }) {
  if (!phone) return null;
  return html`<p class="seller-number" dir="ltr">${phone}</p>
    <div class="pair"><a class="btn wa" href=${waLink(phone, t('sub.waMessage'))} target="_blank" rel="noopener"><${Icon} name="brand-whatsapp" />${t('act.whatsapp')}</a>
    <a class="btn" href=${`tel:${phone}`}><${Icon} name="phone-call" />${t('act.call')}</a></div>`;
}

export function Locked() {
  const { store, saver, today } = useApp();
  const [busy, run] = useBusy();
  const again = () => run(async () => {
    const reached = await saver.save();
    if (!reached) toast(errorText(saver.error));
    else if (subscriptionState(store.meta.get('subscription'), today).state === 'locked') toast(t('sub.still'));
  });
  return html`<main id="main" class="gate">
    <${Brand} />
    <div class="gate-body gate-lock">
      <span class="gate-icon"><${Icon} name="lock" /></span>
      <h1>${t('sub.lockedTitle')}</h1>
      <p>${t('sub.lockedBody')}</p>
      <${Seller} phone=${store.meta.get('subscription')?.contactPhone} />
      <button type="button" class="btn slim" onClick=${again} disabled=${busy}><${Icon} name=${busy ? 'loader-2' : 'refresh'} />${t('sub.check')}</button>
    </div></main>`;
}

const endingText = (daysLeft) => (daysLeft > 0 ? t('sub.ending', { days: count(daysLeft, 'day') }) : daysLeft === 0 ? t('sub.lastDay') : t('sub.ended'));

/** Opens by itself once a week during the last month, and every day during the last week. */
export function EndingNotice({ daysLeft }) {
  const { store, today } = useApp();
  const seen = store.meta.get('endingSeen');
  if (seen && daysBetween(seen, today) < (daysLeft > 7 ? 7 : 1)) return null;
  const close = () => store.setMeta('endingSeen', today);
  return html`<${Sheet} title=${endingText(daysLeft)} onClose=${close} foot=${html`<button type="button" class="btn primary grow" onClick=${close}>${t('sub.later')}</button>`}>
    <p>${t('sub.call')}</p>
    <${Seller} phone=${store.meta.get('subscription')?.contactPhone} />
  <//>`;
}

/** Stays on the first screen for the whole last month. */
export const EndingBar = ({ daysLeft }) => {
  const { store } = useApp();
  const phone = store.meta.get('subscription')?.contactPhone;
  return html`<a class="bar" href=${phone ? `tel:${phone}` : '#/settings'}><${Icon} name="calendar-due" /><span>${endingText(daysLeft)}</span>${phone && html`<b dir="ltr">${phone}</b>`}</a>`;
};
