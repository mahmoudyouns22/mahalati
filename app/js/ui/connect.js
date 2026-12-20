// Connecting a device to its private repository, by photographing a code or pasting a key.

import { html, useState, useEffect } from '../../vendor/preact.js';
import { Icon, Field, Choice, Sheet, useApp, useBusy, toast, errorText } from './parts.js';
import { defaultRepo } from '../config.js';
import { readPairing, readQrPhoto, writePairing, qrSvg } from '../pairing.js';
import { back } from '../router.js';
import { t } from '../i18n.js';

const onPhone = () => matchMedia('(pointer: coarse)').matches;

/** GitHub's own page for making a key, with everything filled in except the repository. */
function keyPage(owner, repo) {
  const query = new URLSearchParams({ name: repo, target_name: owner, expires_in: 'none', contents: 'write' });
  return `https://github.com/settings/personal-access-tokens/new?${query}`;
}

export function Connect({ onDone }) {
  const { saver, store } = useApp();
  const start = saver.link ?? defaultRepo();
  const [way, setWay] = useState(onPhone() && !saver.link ? 'scan' : 'key');
  const [address, setAddress] = useState(`${start.owner}/${start.repo}`);
  const [token, setToken] = useState('');
  const [error, setError] = useState(null);
  const [busy, run] = useBusy();

  const connect = (link) => run(async () => {
    setError(null);
    try {
      if (!store.meta.get('device')) await store.setMeta('device', onPhone() ? t('set.phone') : t('set.laptop'));
      await saver.connect(link);
      navigator.storage?.persist?.();
      toast(t('con.done'));
      onDone?.();
    } catch (problem) {
      if (!problem.kind) console.error(problem);
      setError(errorText(problem));
    }
  });
  const scan = async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    const link = readPairing(await readQrPhoto(file).catch(() => null));
    if (link) connect(link); else setError(t('con.noCode'));
  };
  const paste = () => {
    const [owner, repo] = address.trim().replace(/^https:\/\/github\.com\//, '').split('/');
    if (owner && repo && token.trim()) connect({ owner, repo, token: token.trim() });
    else setError(errorText({ kind: token.trim() ? 'missing' : 'auth' }));
  };

  return html`<div class="connect">
    <${Choice} name="way" hideLabel label=${t('con.title')} value=${way} onChange=${(id) => { setWay(id); setError(null); }} options=${[['scan', t('con.scan'), 'qrcode'], ['key', t('con.key'), 'key']]} />
    ${way === 'scan' ? html`
      <p>${t('con.scanHint')}</p>
      <label class="btn primary" aria-busy=${busy}><input class="sr" type="file" accept="image/*" capture="environment" onChange=${scan} disabled=${busy} />
        <${Icon} name=${busy ? 'loader-2' : 'camera'} />${busy ? t('con.checking') : t('con.scanGo')}</label>`
    : html`
      <a class="btn" href=${keyPage(...address.split('/'))} target="_blank" rel="noopener"><${Icon} name="external-link" />${t('con.open')}</a>
      <p>${t('con.pick', { repo: address.split('/')[1] ?? '' })}</p>
      <${Field} label=${t('con.repo')}><input type="text" dir="ltr" autocapitalize="off" autocomplete="off" spellcheck=${false} value=${address} onInput=${(event) => setAddress(event.target.value)} /><//>
      <${Field} label=${t('con.paste')}><input type="password" dir="ltr" autocomplete="off" value=${token} onInput=${(event) => setToken(event.target.value)} onKeyDown=${(event) => { if (event.key === 'Enter') paste(); }} /><//>
      <button type="button" class="btn primary" onClick=${paste} disabled=${busy}><${Icon} name=${busy ? 'loader-2' : 'link'} />${busy ? t('con.checking') : t('con.go')}</button>`}
    ${error && html`<p class="field-error" role="alert"><${Icon} name="alert-triangle" />${error}</p>`}
  </div>`;
}

export const ConnectSheet = () => html`<${Sheet} title=${t('con.title')} onClose=${() => back('/settings')}>
  <p class="quiet">${t('con.intro')}</p>
  <${Connect} onDone=${() => back('/settings')} />
<//>`;

export function PairSheet() {
  const { saver } = useApp();
  const [svg, setSvg] = useState(null);
  const [shown, setShown] = useState(false);
  useEffect(() => { if (shown) qrSvg(writePairing(saver.link)).then(setSvg); }, [shown]);
  return html`<${Sheet} title=${t('set.pair')} onClose=${() => back('/settings')}>
    <p>${t('pair.steps')}</p>
    <p class="field-error"><${Icon} name="alert-triangle" />${t('pair.warn')}</p>
    ${svg ? html`<div class="qr" dangerouslySetInnerHTML=${{ __html: svg }}></div>`
      : html`<button type="button" class="btn primary" onClick=${() => setShown(true)}><${Icon} name="qrcode" />${t('pair.show')}</button>`}
  <//>`;
}
