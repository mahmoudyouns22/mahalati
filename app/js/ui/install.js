// Offering to put the app on the home screen, where it opens on its own and works offline.

import { html, useState, useEffect } from '../../vendor/preact.js';
import { Icon, useApp } from './parts.js';
import { CopyInvite } from './connect.js';
import { t } from '../i18n.js';

let offer = null;
const listeners = new Set();
addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  offer = event;
  for (const fn of listeners) fn();
});
addEventListener('appinstalled', () => { offer = null; for (const fn of listeners) fn(); });

const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const iphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);

export function InstallCard({ canHide }) {
  const { store, saver, demo } = useApp();
  const [, redraw] = useState(0);
  useEffect(() => {
    const fn = () => redraw((n) => n + 1);
    listeners.add(fn);
    return () => listeners.delete(fn);
  }, []);
  if (demo || installed() || !(offer || iphone()) || (canHide && store.meta.get('installLater'))) return null;
  // On an iPhone the app on the home screen starts empty, apart from everything done in the browser.
  const needsCode = iphone() && saver.link;
  return html`<section class="install"><${Icon} name="download" /><div><b>${t('ins.title')}</b><p>${iphone() ? t('ins.ios') : t('ins.body')}</p>${needsCode && html`<p>${t('ins.iosCode')}</p>`}</div>
    <div class="install-go">${needsCode && html`<${CopyInvite} class="slim" />`}${offer && html`<button type="button" class="btn primary slim" onClick=${() => offer.prompt()}>${t('ins.go')}</button>`}
      ${canHide && html`<button type="button" class="btn slim" onClick=${() => store.setMeta('installLater', true)}>${t('ins.later')}</button>`}</div></section>`;
}
