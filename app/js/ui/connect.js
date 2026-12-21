// Activating a device: by opening a link, pasting a code, or photographing the code on another device.

import { html, useState, useEffect } from '../../vendor/preact.js';
import { Icon, Field, Sheet, useApp, useBusy, toast, errorText } from './parts.js';
import { defaultRepo } from '../config.js';
import { readCode, readQrPhoto, inviteLink, samePlace, qrSvg } from '../pairing.js';
import { Seller } from './seller.js';
import { waShare } from '../whatsapp.js';
import { back } from '../router.js';
import { t } from '../i18n.js';

const onPhone = () => matchMedia('(pointer: coarse)').matches;

/** Why a code did not work. Without internet nothing can be said about it yet. */
export function codeProblem(problem) {
  if (!problem.kind) console.error(problem);
  return problem.kind === 'offline' ? t('con.offline') : errorText(problem);
}

export function Connect({ invite, onDone }) {
  const { saver, store } = useApp();
  const [code, setCode] = useState(invite ?? '');
  const [alone, setAlone] = useState(Boolean(invite)); // a link asks nothing of the person unless it fails
  const [moveTo, setMoveTo] = useState(null);
  const [error, setError] = useState(null);
  const [busy, run] = useBusy();

  const fail = (text) => { setAlone(false); setError(text); };
  const connect = (link) => run(async () => {
    try {
      if (!store.meta.get('device')) await store.setMeta('device', onPhone() ? t('set.phone') : t('set.laptop'));
      await saver.connect(link);
      navigator.storage?.persist?.();
      toast(t('con.done'));
      onDone?.();
    } catch (problem) { fail(codeProblem(problem)); }
  });
  /** A code for another place would send this device's records there, so that is asked about first. */
  const use = (text) => {
    const link = readCode(text, defaultRepo());
    setError(null);
    setMoveTo(null);
    if (!link) fail(t('con.bad'));
    else if (saver.link && !samePlace(saver.link, link)) setMoveTo(link);
    else connect(link);
  };
  useEffect(() => { if (invite) use(invite); }, []);
  const scan = async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    const text = await readQrPhoto(file).catch(() => null);
    if (readCode(text)) use(text); else fail(t('con.noCode'));
  };

  if (alone) return html`<p class="joining" role="status"><${Icon} name="loader-2" />${t('con.checking')}</p>`;
  return html`<div class="connect">
    <${Field} label=${t('con.code')} error=${error}><input type="password" dir="ltr" autocomplete="off" value=${code} onInput=${(event) => setCode(event.target.value)} onKeyDown=${(event) => { if (event.key === 'Enter') use(code); }} /><//>
    ${moveTo ? html`<div class="ask"><p class="field-error"><${Icon} name="alert-triangle" />${t('con.move')}</p>
        <button type="button" class="btn" onClick=${() => connect(moveTo)} disabled=${busy}>${t('con.moveGo')}</button></div>`
      : html`<button type="button" class="btn primary" onClick=${() => use(code)} disabled=${busy} aria-busy=${busy}><${Icon} name=${busy ? 'loader-2' : 'key'} />${busy ? t('con.checking') : t('con.go')}</button>`}
    <div class="other-way"><p>${t('con.scanHint')}</p>
      <label class="btn" aria-busy=${busy}><input class="sr" type="file" accept="image/*" capture="environment" onChange=${scan} disabled=${busy} /><${Icon} name="qrcode" />${t('con.scanGo')}</label></div>
  </div>`;
}

/** Saving stopped for a reason only the seller can put right: the key, or the place it opens. */
const NEEDS_SELLER = ['auth', 'forbidden', 'missing', 'public', 'damaged'];

export function ConnectSheet() {
  const { error } = useApp().saver;
  return html`<${Sheet} title=${t('con.title')} onClose=${() => back('/settings')}>
    <p class="quiet">${t('con.intro')}</p>
    ${NEEDS_SELLER.includes(error?.kind) && html`<p class="field-error"><${Icon} name="alert-triangle" />${errorText(error)}</p><${Seller} />`}
    <${Connect} onDone=${() => back('/settings')} />
  <//>`;
}

/** Puts the activation link on the clipboard, or shows it ready to copy where the browser does not allow that. */
export function CopyInvite({ class: extra = '' }) {
  const { saver } = useApp();
  const copy = () => {
    const link = inviteLink(saver.link);
    navigator.clipboard.writeText(link).then(() => toast(t('pair.copied')), () => prompt(t('pair.copy'), link));
  };
  return html`<button type="button" class=${`btn ${extra}`} onClick=${copy}><${Icon} name="copy" />${t('pair.copy')}</button>`;
}

export function PairSheet() {
  const { saver } = useApp();
  const [svg, setSvg] = useState(null);
  const link = inviteLink(saver.link);
  return html`<${Sheet} title=${t('set.pair')} onClose=${() => back('/settings')}>
    <p>${t('pair.steps')}</p>
    <p class="field-error"><${Icon} name="alert-triangle" />${t('pair.warn')}</p>
    ${svg ? html`<div class="qr" dangerouslySetInnerHTML=${{ __html: svg }}></div>
        <a class="btn wa touch-only" href=${waShare(t('pair.message', { link }))}><${Icon} name="brand-whatsapp" />${t('pair.send')}</a>
        <${CopyInvite} />`
      : html`<button type="button" class="btn primary" onClick=${() => qrSvg(link).then(setSvg)}><${Icon} name="qrcode" />${t('pair.show')}</button>`}
  <//>`;
}
