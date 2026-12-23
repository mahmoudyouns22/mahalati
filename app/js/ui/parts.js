// Small pieces every screen is built from.

import { html, createContext, useContext, useState, useEffect, useLayoutEffect, useRef, useCallback } from '../../vendor/preact.js';
import { icons } from './icons.js';
import { t, currencyName, dateLabel } from '../i18n.js';
import { isDate } from '../dates.js';
import { grouped, latinDigits, parseAmount } from '../format.js';

/** { store, saver, model, today, demo } for any screen that asks. */
export const App = createContext(null);
export const useApp = () => useContext(App);

/** `flip` is for arrows, which point the other way in a left-to-right language. */
export const Icon = ({ name, flip }) => html`<svg class=${flip ? 'icon flip' : 'icon'} viewBox="0 0 24 24" aria-hidden="true"
  dangerouslySetInnerHTML=${{ __html: icons[name] }} />`;

export const IconButton = ({ icon, label, flip, class: extra = '', ...rest }) => html`
  <button type="button" class=${`icon-btn ${extra}`} aria-label=${label} title=${label} ...${rest}><${Icon} name=${icon} flip=${flip} /></button>`;

/**
 * Opens a dialog with its screen and closes it with it. A phone's Back button may also close a dialog
 * by itself, without asking first. The screen then follows, or its button would do nothing afterwards.
 */
export function useModal(onClose) {
  const ref = useRef();
  const leaving = useRef(false);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    if (!dialog.querySelector('[autofocus]')) dialog.focus();
    return () => { leaving.current = true; dialog.close(); };
  }, []);
  return {
    ref,
    // Leaving the camera or the photo picker without a photo is a `cancel` too, but not of the dialog.
    onCancel: (event) => { if (event.target !== ref.current) return; event.preventDefault(); onClose(); },
    onClose: () => { if (!leaving.current) onClose(); },
  };
}

/** A dialog that slides up from the bottom on a phone and sits in the middle of a laptop screen. */
export function Sheet({ title, onClose, children, foot, class: extra = '' }) {
  const modal = useModal(onClose);
  // A finger that slips off a form must not throw away what was typed in it.
  const outside = (event) => { if (event.target === modal.ref.current && !foot) onClose(); };
  return html`<dialog ...${modal} class=${`sheet ${extra}`} aria-label=${title} tabindex="-1" onClick=${outside}>
    <div class="sheet-box">
      <header class="sheet-head"><h2>${title}</h2><${IconButton} icon="x" label=${t('close')} onClick=${onClose} /></header>
      <div class="sheet-body">${children}</div>
      ${foot && html`<footer class="sheet-foot">${foot}</footer>`}
    </div>
  </dialog>`;
}

export function Field({ label, hint, error, optional, children }) {
  return html`<label class=${error ? 'field bad' : 'field'}>
    <span class="field-label">${label}${optional && html` <small>${t('optional')}</small>`}</span>
    ${children}
    ${error ? html`<span class="field-error" role="alert"><${Icon} name="alert-triangle" />${error}</span>` : hint && html`<span class="field-hint">${hint}</span>`}
  </label>`;
}

/** Money, with commas appearing while typing and the cursor staying where it was. `onSwap` lets the currency change. */
export function AmountInput({ value, onValue, currency, onSwap, ...rest }) {
  const onInput = ({ target }) => {
    const after = latinDigits(target.value.slice(target.selectionEnd)).replace(/\D/g, '').length;
    const amount = parseAmount(target.value);
    const text = amount === null ? '' : grouped(amount);
    target.value = text;
    let at = text.length;
    for (let left = after; left > 0 && at > 0; at--) if (text[at - 1] !== ',') left--;
    target.setSelectionRange(at, at);
    onValue(amount);
  };
  return html`<span class="amount-box"><input type="text" inputmode="numeric" autocomplete="off" dir="ltr"
    value=${value === null ? '' : grouped(value)} onInput=${onInput} ...${rest} />${onSwap
    ? html`<button type="button" class="amount-unit" aria-label=${`${currencyName(currency)}, ${t('pay.swap')}`} onClick=${onSwap}>${currencyName(currency)}<${Icon} name="arrows-exchange" /></button>`
    : html`<span class="amount-unit">${currencyName(currency)}</span>`}</span>`;
}

/** A date written in the app's own language. The browser would write it in the phone's, sometimes with the month first. */
export function DateInput({ value, onValue, ...rest }) {
  const open = (event) => { if (matchMedia('(pointer: fine)').matches) event.target.showPicker?.(); };
  return html`<span class="date-box"><input type="date" value=${value} onInput=${(event) => onValue(event.target.value)} onClick=${open} ...${rest} />
    <span aria-hidden="true">${isDate(value) && dateLabel(value)}<${Icon} name="calendar" /></span></span>`;
}

/** One choice out of a few, as a row of buttons. options: [[id, label]] */
export function Choice({ label, hideLabel, name, value, options, onChange, class: extra = '' }) {
  return html`<fieldset class=${`choice ${extra}`}>
    <legend class=${hideLabel ? 'sr' : 'field-label'}>${label}</legend>
    <div class="choice-row">${options.map(([id, text, icon]) => html`<label key=${id}>
      <input type="radio" name=${name} checked=${id === value} onChange=${() => onChange(id)} /><span>${icon && html`<${Icon} name=${icon} />`}${text}</span>
    </label>`)}</div>
  </fieldset>`;
}

export const Switch = ({ label, note, checked, onChange }) => html`<label class="line switch">
  <span class="line-text"><b>${label}</b>${note && html`<small>${note}</small>`}</span>
  <input type="checkbox" role="switch" checked=${checked} onChange=${(event) => onChange(event.target.checked)} />
</label>`;

/** items: [{ icon, text, onClick, danger }] */
export function Menu({ items }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef();
  useEffect(() => { if (open) wrap.current.querySelector('[role=menuitem]').focus(); }, [open]);
  const close = () => { setOpen(false); wrap.current.querySelector('.icon-btn').focus(); };
  const onKeyDown = (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (event.key === 'Escape') close();
    if (!step) return;
    event.preventDefault();
    const all = [...wrap.current.querySelectorAll('[role=menuitem]')];
    all[(all.indexOf(document.activeElement) + step + all.length) % all.length].focus();
  };
  return html`<div class="menu-wrap" ref=${wrap} onKeyDown=${open && onKeyDown}>
    <${IconButton} icon="dots-vertical" label=${t('more')} aria-haspopup="menu" aria-expanded=${open} onClick=${() => setOpen(!open)} />
    ${open && html`<div class="menu-back" onClick=${close} />
      <div class="menu" role="menu">${items.map(({ icon, text, onClick, danger }) => html`
        <button type="button" role="menuitem" class=${danger ? 'danger' : ''} onClick=${() => { setOpen(false); onClick(); }}><${Icon} name=${icon} />${text}</button>`)}
      </div>`}
  </div>`;
}

let showToast = () => {};
/** A short message at the bottom. With `action` it carries a button, which says "undo" unless told otherwise. */
export const toast = (text, action, label) => showToast({ text, action, label });

export function Toasts() {
  const [item, setItem] = useState(null);
  const ref = useRef();
  useLayoutEffect(() => { showToast = setItem; }, []); // at once, so a message during the first moment is not lost
  useEffect(() => {
    if (!item) return undefined;
    // Re-opening puts the message above any dialog that is showing.
    ref.current.hidePopover?.();
    ref.current.showPopover?.();
    const timer = setTimeout(() => setItem(null), item.label ? 600000 : item.action ? 8000 : 4000);
    return () => clearTimeout(timer);
  }, [item]);
  return html`<div ref=${ref} class="toast" popover="manual" role="status" hidden=${!item}>
    ${item && html`<span>${item.text}</span>${item.action && html`<button type="button" onClick=${() => { setItem(null); item.action(); }}>${item.label ?? t('undo')}</button>`}${item.label && html`<${IconButton} icon="x" label=${t('close')} onClick=${() => setItem(null)} />`}`}
  </div>`;
}

export const errorText = (error) => t(`err.${error?.kind ?? 'other'}`);

/** Runs a save once, however many times the button is pressed, and says so if it fails. */
export function useBusy() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = useCallback(async (work) => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    try {
      return await work();
    } catch (error) {
      console.error(error);
      toast(error.kind ? errorText(error) : t('err.device'));
      return undefined;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);
  return [busy, run];
}

/** Shows a photo kept as raw data, and lets go of the memory afterwards. */
export function usePhotoUrl(load, key) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let made, gone = false;
    setUrl(null);
    Promise.resolve(load()).then((data) => {
      if (!data || gone) return;
      made = URL.createObjectURL(new Blob([data], { type: 'image/jpeg' }));
      setUrl(made);
    }).catch(() => {});
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, [key]);
  return url;
}
