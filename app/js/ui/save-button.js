// The small button that sends everything to GitHub, and always tells the truth about it.

import { html } from '../../vendor/preact.js';
import { Icon, useApp, toast, errorText } from './parts.js';
import { go } from '../router.js';
import { t } from '../i18n.js';

const ICONS = { off: 'cloud-plus', saving: 'loader-2', offline: 'cloud-off', problem: 'cloud-x', waiting: 'cloud-upload', saved: 'cloud-check' };

function label(saver, pending) {
  if (saver.state === 'saving' && saver.progress) return t('save.photos', { done: saver.progress.done + 1, total: saver.progress.total });
  return t(`save.${saver.state}`, { n: pending });
}

export function SaveButton() {
  const { saver, store, demo } = useApp();
  if (demo) return null;
  const press = async () => {
    if (saver.state === 'off') return go('/settings/connect');
    if (await saver.save()) return toast(t('save.done'));
    if (saver.error) toast(errorText(saver.error));
    if (saver.error?.kind === 'auth') go('/settings/connect');
    return undefined;
  };
  return html`<button type="button" class="save" data-state=${saver.state} onClick=${press} aria-live="polite">
    <${Icon} name=${ICONS[saver.state]} /><span>${label(saver, store.pending)}</span></button>`;
}
