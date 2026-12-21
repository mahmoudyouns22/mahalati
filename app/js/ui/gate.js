// Everything that can stand in front of the app: the first visit, the code lock, and the yearly fee.

import { html, useState, useEffect, useRef } from '../../vendor/preact.js';
import { Icon, Sheet, Field, Choice, useApp, useBusy, toast, errorText } from './parts.js';
import { Connect, codeProblem } from './connect.js';
import { Seller } from './seller.js';
import { defaultRepo } from '../config.js';
import { readCode, samePlace } from '../pairing.js';
import { pinMatches, waitAfter } from '../pin.js';
import { subscriptionState } from '../subscription.js';
import { latinDigits } from '../format.js';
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

/** The first screen on a new device. Nothing opens before it is activated, which the seller's link does by itself. */
export function Activate({ invite }) {
  const { store } = useApp();
  return html`<main id="main" class="gate">
    <${Brand} />
    <div class="gate-body">
      <h1>${t('act.title')}</h1>
      ${!invite && html`<p>${t('act.help')}</p>`}
      <${Connect} invite=${invite} />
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
  const [busy, run] = useBusy();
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
  /** Any key to the same data opens it. One this device has not seen, like a new one from the seller, has to work first. */
  const recover = () => run(async () => {
    const link = readCode(key, defaultRepo());
    if (!link || !samePlace(link, saver.link)) { setNote(t('pin.wrong')); return; }
    if (link.token !== saver.link.token) try { await saver.connect(link); } catch (problem) { setNote(codeProblem(problem)); return; }
    await store.setMeta('pin', null);
    await store.setMeta('pinTries', null);
    onOpen();
  });
  return html`<main id="main" class="gate pin-gate">
    <span class="gate-icon"><${Icon} name="lock" /></span>
    <h1>${t('pin.enter')}</h1>
    <p class="field-error" role="alert">${left > 0 ? t('pin.wait', { n: left }) : note}</p>
    ${forgot ? html`<div class="gate-body">
        <${Field} label=${t('con.code')} hint=${t('pin.forgotNote')}><input type="password" dir="ltr" autocomplete="off" value=${key} onInput=${(event) => setKey(event.target.value)} /><//>
        <button type="button" class="btn primary" onClick=${recover} disabled=${busy} aria-busy=${busy}><${Icon} name=${busy ? 'loader-2' : 'lock-open'} />${t('pin.open')}</button>
        <${Seller} /></div>`
      : html`<${CodeEntry} onCode=${check} disabled=${left > 0} />
        <button type="button" class="btn slim" onClick=${() => { setNote(null); setForgot(true); }}>${t('pin.forgot')}</button>`}
  </main>`;
}

// The yearly fee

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
      <${Seller} message=${t('sub.waMessage')} />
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
    <${Seller} message=${t('sub.waMessage')} />
  <//>`;
}

/** Stays on the first screen for the whole last month. */
export const EndingBar = ({ daysLeft }) => {
  const { store } = useApp();
  const phone = store.meta.get('subscription')?.contactPhone;
  return html`<a class="bar" href=${phone ? `tel:${phone}` : '#/settings'}><${Icon} name="calendar-due" /><span>${endingText(daysLeft)}</span>${phone && html`<b dir="ltr">${phone}</b>`}</a>`;
};
