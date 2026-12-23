// Settings, and the screens behind them.

import { html, useState, useEffect } from '../../vendor/preact.js';
import { Icon, Sheet, Field, Choice, Switch, useApp, useBusy, toast, errorText } from './parts.js';
import { SaveButton } from './save-button.js';
import { ConnectSheet, PairSheet, CopyInvite } from './connect.js';
import { CodeEntry } from './gate.js';
import { InstallCard } from './install.js';
import { Seller } from './seller.js';
import { RateSheet } from './rate.js';
import { firstCurrency } from '../accounts.js';
import { readVersion } from '../sync.js';
import { PER_PAGE } from '../github.js';
import { makePin } from '../pin.js';
import { templateFor, showParts, readParts, previewText } from '../whatsapp.js';
import { defaultMessage, t, lang, languages, when, count, amount, dateLabel, deviceLabel, spanLabel } from '../i18n.js';
import { back, replace } from '../router.js';
import { grouped } from '../format.js';

const close = () => back('/settings');

const Row = ({ icon, title, note, href, onClick }) => {
  const inside = html`<span class="line-icon"><${Icon} name=${icon} /></span><span class="line-text"><b>${title}</b>${note && html`<small>${note}</small>`}</span><span class="line-end"><${Icon} name="chevron-right" flip /></span>`;
  return href ? html`<a class="line" href=${href}>${inside}</a>` : html`<button type="button" class="line" onClick=${onClick}>${inside}</button>`;
};

export function Settings({ sheet }) {
  const { store, saver, demo } = useApp();
  const meta = (key) => store.meta.get(key);
  const sub = meta('subscription');
  const rate = store.get('setting', 'rate');
  const Open = SHEETS[sheet] ?? (!demo && OWN[sheet]);
  return html`<main id="main" class="page settings">
    <header class="page-head"><h1>${t('tab.settings')}</h1><${SaveButton} /></header>
    <${InstallCard} />
    <section class="block"><h2>${t('set.general')}</h2>
      <${Choice} name="lang" label=${t('set.language')} value=${lang()} onChange=${(id) => store.setMeta('lang', id)} options=${languages.map((l) => [l.id, l.name])} />
      <${Choice} name="theme" label=${t('set.theme')} value=${meta('theme') ?? 'auto'} onChange=${(id) => store.setMeta('theme', id)} options=${[['auto', t('set.auto'), 'sun-moon'], ['day', t('set.day'), 'sun'], ['night', t('set.night'), 'moon']]} />
      <${Row} icon="arrows-exchange" title=${t('rate.title')} note=${rate && `${t('rate.pill')} = ${amount(rate.per100, 'IQD')}`} href="#/settings/rate" />
      <${Row} icon="brand-whatsapp" title=${t('set.message')} href="#/settings/message" />
    </section>
    ${!demo && html`<section class="block"><h2>${t('set.saving')}</h2>
      <${Row} icon="cloud-check" title=${t('con.title')} note=${meta('savedAt') ? t('set.linked', { when: when(meta('savedAt')) }) : t('save.problem')} href="#/settings/connect" />
      ${saver.error?.kind === 'damaged' && html`<p class="field-error"><${Icon} name="alert-triangle" />${errorText(saver.error)}</p>`}
      <${Switch} label=${t('set.autosave')} note=${t('set.autosaveNote')} checked=${meta('autosave') !== false} onChange=${(on) => store.setMeta('autosave', on)} />
      <${DeviceName} />
      <${Row} icon="devices" title=${t('set.pair')} href="#/settings/pair" />
      <${Row} icon="history" title=${t('set.versions')} href="#/settings/versions" />
      <${Row} icon="door-exit" title=${t('off.title')} href="#/settings/off" />
    </section>`}
    <section class="block"><h2>${t('set.data')}</h2>
      <${Row} icon="archive" title=${t('set.archive')} href="#/settings/archive" />
      <${Row} icon="trash" title=${t('set.bin')} href="#/settings/bin" />
      ${!demo && html`<${Row} icon=${meta('pin') ? 'lock' : 'lock-open'} title=${t('set.pin')} note=${meta('pin') ? t('pin.on') : t('pin.off')} href="#/settings/pin" />`}
    </section>
    ${sub?.paidUntil && html`<section class="block"><h2>${t('set.sub')}</h2><p class="line"><span class="line-icon"><${Icon} name="calendar-check" /></span><span class="line-text"><b>${t('set.subUntil', { date: dateLabel(sub.paidUntil) })}</b></span></p></section>`}
    ${sub?.contactPhone && html`<section class="block"><h2>${t('help.title')}</h2><p class="quiet">${t('help.body')}</p><${Seller} /></section>`}
    ${Open && html`<${Open} />`}
  </main>`;
}

function DeviceName() {
  const { store } = useApp();
  return html`<${Field} label=${t('set.device')}><input type="text" maxlength="30" value=${deviceLabel(store.meta.get('device')) ?? ''} onChange=${(event) => store.setMeta('device', event.target.value.trim() || undefined)} /><//>`;
}

function Versions() {
  const { store, saver } = useApp();
  const [pages, setPages] = useState([]);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null);
  const [busy, run] = useBusy();
  const load = () => saver.client.history(pages.length + 1).then((next) => { setError(null); setPages([...pages, next]); }, setError);
  useEffect(() => { load(); }, []);
  // A save made while this is open moves the last line of a page onto the next page too.
  const list = [...new Map(pages.flat().map((v) => [v.sha, v])).values()];
  const details = (message) => { try { return JSON.parse(message.split('\n\n')[1]); } catch { return null; } };
  const restore = (version) => run(async () => {
    // The present is saved first, so going back can itself be undone.
    if (!(await saver.save())) { toast(errorText(saver.error)); return; }
    await store.rewind(await readVersion(saver.client, version.sha));
    close();
    toast(t('ver.done'));
    saver.save();
  });
  return html`<${Sheet} title=${t('set.versions')} onClose=${close}>
    <p class="quiet">${t('ver.note')}</p>
    ${!pages.length && !error && html`<ul class="list waiting">${[1, 2, 3, 4].map(() => html`<li class="line"><span class="line-text"><b></b><small></small></span></li>`)}</ul>`}
    <ul class="list">${list.map((version, i) => {
      const about = details(version.message);
      const what = about && Object.entries(about.counts).map(([unit, n]) => count(n, unit)).join(' + ');
      const at = when(Date.parse(version.date));
      return html`<li key=${version.sha}>
        <button type="button" class="line" aria-expanded=${open === version.sha} disabled=${i === 0} onClick=${() => setOpen(open === version.sha ? null : version.sha)}>
          <span class="line-icon"><${Icon} name="history" /></span><span class="line-text"><b>${at}</b><small>${[deviceLabel(about?.device), what].filter(Boolean).join(t('list.comma'))}</small></span>${i === 0 && html`<span class="line-end paid">${t('ver.now')}</span>`}</button>
        ${open === version.sha && html`<div class="ask"><p>${t('ver.sure', { when: at })}</p><button type="button" class="btn primary" disabled=${busy} onClick=${() => restore(version)}><${Icon} name=${busy ? 'loader-2' : 'restore'} />${t('ver.back')}</button></div>`}
      </li>`;
    })}</ul>
    ${error && html`<p class="field-error"><${Icon} name="alert-triangle" />${errorText(error)}</p>`}
    ${pages.at(-1)?.length === PER_PAGE && html`<button type="button" class="btn slim" disabled=${busy} onClick=${() => run(load)}><${Icon} name=${busy ? 'loader-2' : 'history'} />${t('ver.older')}</button>`}
  <//>`;
}

function Bin() {
  const { store } = useApp();
  const [asked, setAsked] = useState(false);
  const [busy, run] = useBusy();
  const about = {
    shop: (r) => ['building-store', r.name, r.area],
    place: (r) => ['home-dollar', r.name, r.area],
    tenancy: (r) => ['user', r.name, store.get('shop', r.shopId)?.name],
    payment: (r) => { const tenancy = store.get('tenancy', r.tenancyId) ?? store.get('place', r.tenancyId); return ['coins', amount(r.amount, r.currency ?? (tenancy ? firstCurrency(tenancy) : 'IQD')), `${tenancy?.name ?? ''} ${dateLabel(r.date)}`]; },
    photo: (r) => ['photo', (store.get('shop', r.shopId) ?? store.get('place', r.shopId))?.name ?? '', null, store.thumbs.get(r.id)?.thumb],
  };
  const items = Object.keys(about).flatMap((type) => store.all(type, { deleted: true }).map((rec) => ({ type, rec }))).sort((a, b) => b.rec.deletedAt - a.rec.deletedAt).slice(0, 200);
  const restore = async ({ type, rec }) => { await store.restore(type, rec.id); toast(t('bin.restored')); };
  const empty = () => run(async () => { await store.emptyBin(); setAsked(false); toast(t('bin.cleared')); });
  return html`<${Sheet} title=${t('set.bin')} onClose=${close}>
    ${!items.length && html`<p class="quiet">${t('bin.empty')}</p>`}
    <ul class="list">${items.map((item) => {
      const [icon, title, note, picture] = about[item.type](item.rec);
      return html`<li key=${item.rec.id} class="line"><span class="line-icon">${picture ? html`<img src=${picture} alt="" />` : html`<${Icon} name=${icon} />`}</span>
        <span class="line-text"><b>${title}</b><small>${[note, when(item.rec.deletedAt)].filter(Boolean).join(t('list.comma'))}</small></span>
        <button type="button" class="btn slim" onClick=${() => restore(item)}><${Icon} name="restore" />${t('bin.restore')}</button></li>`;
    })}</ul>
    ${items.length > 0 && (asked
      ? html`<div class="ask"><p>${t('bin.clearNote')}</p><button type="button" class="btn danger" disabled=${busy} onClick=${empty}><${Icon} name="trash" />${t('bin.clearGo')}</button></div>`
      : html`<button type="button" class="btn slim" onClick=${() => setAsked(true)}><${Icon} name="trash" />${t('bin.clear')}</button>`)}
  <//>`;
}

function Archive() {
  const { model } = useApp();
  const past = model.rows.flatMap((row) => row.past.map((old) => ({ shop: row.shop, ...old }))).sort((a, b) => ((a.tenancy.leftOn ?? '') < (b.tenancy.leftOn ?? '') ? 1 : -1));
  return html`<${Sheet} title=${t('set.archive')} onClose=${close}>
    ${!past.length && html`<p class="quiet">${t('arc.empty')}</p>`}
    <ul class="list">${past.map(({ shop, tenancy, book }) => html`<li key=${tenancy.id}><a class="line" href=${`#/shop/${shop.id}/past/${tenancy.id}`}>
      <span class="line-text"><b>${tenancy.name}</b><small>${shop.name} (${spanLabel(tenancy)})</small></span>
      <span class=${`line-end ${book.owed ? 'late' : 'paid'}`}>${book.owed ? grouped(book.owed) : t('shop.clear')}</span></a></li>`)}</ul>
  <//>`;
}

/** For a device that is sold, lent, or only used to set the app up. */
function Off() {
  const { saver } = useApp();
  const [busy, run] = useBusy();
  const leave = () => run(async () => {
    if (!(await saver.leave())) { toast(saver.error ? errorText(saver.error) : t('off.waiting')); return; }
    replace('/');
    toast(t('off.done'));
  });
  return html`<${Sheet} title=${t('off.title')} onClose=${close} foot=${html`<button type="button" class="btn danger grow" disabled=${busy} aria-busy=${busy} onClick=${leave}><${Icon} name=${busy ? 'loader-2' : 'door-exit'} />${t('off.go')}</button>`}>
    <p>${t('off.note')}</p><p>${t('off.again')}</p>
    <${CopyInvite} />
  <//>`;
}

function Pin() {
  const { store } = useApp();
  const [first, setFirst] = useState(null);
  const [note, setNote] = useState(null);
  const has = store.meta.get('pin');
  const enter = async (code) => {
    if (!first) { setNote(null); setFirst(code); return; }
    if (code !== first) { setFirst(null); setNote(t('pin.differ')); return; }
    await store.setMeta('pin', await makePin(code));
    close();
    toast(t('pin.saved'));
  };
  const remove = async () => { await store.setMeta('pin', null); close(); toast(t('pin.removed')); };
  return html`<${Sheet} title=${t('set.pin')} onClose=${close}>
    ${has ? html`<p>${t('pin.on')}</p><button type="button" class="btn danger" onClick=${remove}><${Icon} name="lock-open" />${t('delete')}</button>`
    : html`<p class="center">${first ? t('pin.again') : t('pin.new')}</p>${note && html`<p class="field-error" role="alert">${note}</p>`}<${CodeEntry} key=${first ? 2 : 1} onCode=${enter} />`}
  <//>`;
}

function Message() {
  const { store } = useApp();
  const [id, setId] = useState(lang());
  const [drafts, setDrafts] = useState(() => Object.fromEntries(languages.map((l) => [l.id, showParts(templateFor(store, l.id), l.id)])));
  const [busy, run] = useBusy();
  const save = () => run(async () => {
    const patch = {};
    for (const l of languages) {
      const written = readParts(drafts[l.id], l.id).trim();
      patch[l.id] = written && written !== defaultMessage(l.id) ? written : undefined;
    }
    await store.save([{ type: 'setting', id: 'messages', patch }]);
    close();
    toast(t('form.saved'));
  });
  return html`<${Sheet} title=${t('set.message')} onClose=${close} foot=${html`<button type="button" class="btn primary grow" disabled=${busy} onClick=${save}><${Icon} name="check" />${t('save')}</button>`}>
    <${Choice} name="message-lang" hideLabel label=${t('set.language')} value=${id} onChange=${setId} options=${languages.map((l) => [l.id, l.name])} />
    <${Field} label=${t('set.message')} hint=${t('msg.note')}><textarea rows="6" dir=${id === 'en' ? 'ltr' : 'rtl'} value=${drafts[id]} onInput=${(event) => setDrafts({ ...drafts, [id]: event.target.value })}></textarea><//>
    <button type="button" class="btn slim" onClick=${() => setDrafts({ ...drafts, [id]: showParts(defaultMessage(id), id) })}><${Icon} name="refresh" />${t('msg.reset')}</button>
    <p class="field-label">${t('msg.preview')}</p>
    <p class="bubble" dir=${id === 'en' ? 'ltr' : 'rtl'}>${previewText(readParts(drafts[id], id), id)}</p>
  <//>`;
}

const SHEETS = { rate: () => html`<${RateSheet} onClose=${close} />`, bin: Bin, archive: Archive, message: Message };
/** What only an activated device has. The samples are never saved anywhere. */
const OWN = { connect: ConnectSheet, pair: PairSheet, versions: Versions, off: Off, pin: Pin };
