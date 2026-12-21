// The number of whoever sold the app, with a button for WhatsApp and one for a call. The panel writes the number.

import { html } from '../../vendor/preact.js';
import { Icon, useApp } from './parts.js';
import { waLink } from '../whatsapp.js';
import { t } from '../i18n.js';

export function Seller({ message = t('help.message') }) {
  const phone = useApp().store.meta.get('subscription')?.contactPhone;
  if (!phone) return null;
  const chat = waLink(phone, message);
  return html`<div class="seller"><p class="seller-number" dir="ltr">${phone}</p>
    <div class="pair">${chat && html`<a class="btn wa" href=${chat} target="_blank" rel="noopener"><${Icon} name="brand-whatsapp" />${t('act.whatsapp')}</a>`}
      <a class="btn" href=${`tel:${phone.replace(/[^\d+]/g, '')}`}><${Icon} name="phone-call" />${t('act.call')}</a></div></div>`;
}
