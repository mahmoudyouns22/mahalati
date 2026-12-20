// Starts the app and decides which screen is showing.

import { html, render, useState, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useErrorBoundary } from '../vendor/preact.js';
import { Store } from './store.js';
import { Saver } from './saver.js';
import { readModel } from './model.js';
import { subscriptionState } from './subscription.js';
import { isoDate } from './dates.js';
import { applyTheme } from './theme.js';
import { setLang, languages, t } from './i18n.js';
import { path, onRoute, back, depthNow, scrollAt } from './router.js';
import { JOIN, readCode, samePlace } from './pairing.js';
import { App, Icon, Toasts, toast, errorText } from './ui/parts.js';
import { Home } from './ui/home.js';
import { Shop, PastTenant } from './ui/shop.js';
import { PaySheet } from './ui/pay.js';
import { NewShop, EditShop, NewTenant, ChangePrice, TenantLeft } from './ui/forms.js';
import { PhotoViewer } from './ui/photo-strip.js';
import { MapPage, PlacePicker } from './ui/map.js';
import { Late } from './ui/late.js';
import { Settings } from './ui/settings.js';
import { RateSheet } from './ui/rate.js';
import { ChooseLanguage, Activate, PinGate, Locked, EndingNotice } from './ui/gate.js';

const LOCK_AFTER = 2 * 60 * 1000;

function parse(address) {
  const [first, second, third, fourth] = address.split('/').filter(Boolean);
  if (first === 'shop') return { page: 'shop', id: second, sheet: third, arg: fourth };
  if (first === 'new' || first === 'rate') return { page: 'home', sheet: first };
  if (['map', 'late', 'settings'].includes(first)) return { page: first, sheet: second };
  return { page: 'home' };
}

/** The sheet on top of a shop's page, found for the right tenant, including ones who moved out. */
function ShopSheet({ row, sheet, arg }) {
  const accounts = [row, ...row.past.map((old) => ({ ...row, ...old }))];
  const withPayment = accounts.find((a) => a.payments?.some((p) => p.id === arg));
  const past = accounts.slice(1).find((a) => a.tenancy.id === arg);
  switch (sheet) {
    case 'pay': return arg ? withPayment && html`<${PaySheet} row=${withPayment} paymentId=${arg} />` : row.tenancy && html`<${PaySheet} row=${row} />`;
    case 'settle': return past && html`<${PaySheet} row=${past} />`;
    case 'past': return past && html`<${PastTenant} row=${past} vacant=${!row.tenancy} />`;
    case 'edit': return html`<${EditShop} row=${row} />`;
    case 'rent': return !row.tenancy && html`<${NewTenant} row=${row} />`;
    case 'price': return row.tenancy && html`<${ChangePrice} row=${row} />`;
    case 'leave': return row.tenancy && html`<${TenantLeft} row=${row} />`;
    case 'place': return html`<${PlacePicker} row=${row} />`;
    case 'photo': return html`<${PhotoViewer} row=${row} photoId=${arg} />`;
    default: return null;
  }
}

const TABS = [['home', '#/', 'building-store', 'tab.shops'], ['map', '#/map', 'map-2', 'tab.map'], ['late', '#/late', 'clock-exclamation', 'tab.late'], ['settings', '#/settings', 'settings', 'tab.settings']];

const Tabs = ({ page, late }) => html`<nav class="tabs">
  <a class="tabs-brand" href="#/" tabindex="-1" aria-hidden="true"><img src="icons/icon.svg" alt="" width="36" height="36" /><b>${t('app.name')}</b></a>
  ${TABS.map(([id, href, icon, label]) => html`<a key=${id} href=${href} aria-current=${page === id ? 'page' : undefined}>
    <span class="tab-icon"><${Icon} name=${icon} />${id === 'late' && late > 0 && html`<span class="badge">${late}</span>`}</span><span>${t(label)}</span></a>`)}
</nav>`;

function Broken() {
  return html`<main class="gate"><div class="gate-body"><h1>${t('app.broken')}</h1><a class="btn primary" href="./">${t('app.reload')}</a></div></main>`;
}

const settled = () => new Promise((done) => { setTimeout(done); });
const stillness = matchMedia('(prefers-reduced-motion: reduce)');

/** Changes screens. Opening a shop carries its picture from the list to the page, and closing puts it back. */
function moveBetween(from, to, draw) {
  if (!document.startViewTransition || stillness.matches) { draw(); return; }
  const thumbOf = (id) => document.querySelector(`[data-shop="${id}"] .thumb`);
  let thumb = from.page === 'home' && to.page === 'shop' && thumbOf(to.id);
  if (thumb) thumb.style.viewTransitionName = 'shop';
  const move = document.startViewTransition(async () => {
    draw();
    await settled();
    if (from.page !== 'shop' || to.page !== 'home') return;
    thumb = thumbOf(from.id);
    if (thumb) thumb.style.viewTransitionName = 'shop';
  });
  move.finished.catch(() => {}).then(() => { if (thumb) thumb.style.viewTransitionName = ''; });
}

function Root({ store, saver, demo, invite }) {
  const [failure] = useErrorBoundary((error) => console.error(error));
  const [, redraw] = useReducer((n) => n + 1, 0);
  const [route, setRoute] = useState(() => parse(path()));
  const [today, setToday] = useState(isoDate());
  const [unlocked, setUnlocked] = useState(false);
  const records = useRef(0);
  const showing = useRef(route);

  useEffect(() => {
    const stops = [
      store.subscribe((reason) => { if (reason !== 'meta') records.current++; redraw(); }),
      saver.subscribe(redraw),
    ];
    const refresh = () => { setToday(isoDate()); applyTheme(store.meta.get('theme')); };
    const minute = setInterval(refresh, 60000);
    let leftAt = 0;
    const onVisible = () => {
      if (document.visibilityState === 'hidden') { leftAt = Date.now(); return; }
      refresh();
      if (leftAt && Date.now() - leftAt > LOCK_AFTER) setUnlocked(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    onRoute(({ swiped }) => {
      const next = parse(path());
      const from = showing.current;
      const draw = () => setRoute(next);
      showing.current = next;
      if (swiped) draw(); else moveBetween(from, next, draw);
    });
    return () => { stops.forEach((stop) => stop()); clearInterval(minute); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  // Nobody has chosen yet: Arabic, whatever language the browser itself is in.
  const language = store.meta.get('lang') ?? 'ar';
  setLang(language);
  useEffect(() => {
    if (!demo) return;
    history.replaceState(history.state, '', `?demo=${language}${location.hash}`);
    demo.translateDemo(store, language);
  }, [language]);
  const linked = Boolean(saver.link);
  useEffect(() => { if (invite && linked) history.replaceState({ depth: depthNow() }, ''); }, [linked]);
  applyTheme(store.meta.get('theme'));
  const model = useMemo(() => readModel(store, today), [records.current, today]);
  const place = `${route.page}/${route.id ?? ''}`;
  useLayoutEffect(() => { scrollTo({ top: scrollAt(depthNow()), behavior: 'instant' }); }, [place]);

  const per100 = store.get('setting', 'rate')?.per100;
  const showIn = store.meta.get('showIn');
  const view = useMemo(() => (per100 && showIn ? { to: showIn, per100 } : null), [per100, showIn]);
  const fee = demo ? { state: 'none' } : subscriptionState(store.meta.get('subscription'), today);
  const row = route.page === 'shop' && model.byId.get(route.id);
  const screen = () => {
    if (failure) return html`<${Broken} />`;
    if (!store.meta.get('lang')) return html`<${ChooseLanguage} />`;
    if (fee.state === 'locked') return html`<${Locked} />`;
    if (!demo && store.meta.get('pin') && !unlocked) return html`<${PinGate} onOpen=${() => setUnlocked(true)} />`;
    if (!demo && !saver.link) return html`<${Activate} invite=${invite} />`;
    return html`<div class="app">
      <${Tabs} page=${route.page === 'shop' ? 'home' : route.page} late=${model.late.length} />
      <div class="view">
        ${demo && html`<p class="bar demo"><${Icon} name="info-circle" /><span>${t('demo.bar')}</span><a href=${`./?lang=${language}`}>${t('demo.exit')}</a></p>`}
        ${route.page === 'home' && html`<${Home} fee=${fee} />`}
        ${route.page === 'map' && html`<${MapPage} key=${document.documentElement.dataset.theme + language} sheet=${route.sheet} />`}
        ${route.page === 'late' && html`<${Late} />`}
        ${route.page === 'settings' && html`<${Settings} sheet=${route.sheet} />`}
        ${route.page === 'shop' && html`<${Shop} key=${route.id} id=${route.id} />`}
        ${route.page === 'home' && route.sheet === 'new' && html`<${NewShop} />`}
        ${route.page === 'home' && route.sheet === 'rate' && html`<${RateSheet} onClose=${() => back('/')} />`}
        ${row && route.sheet && html`<${ShopSheet} key=${`${route.sheet}/${route.arg}`} row=${row} sheet=${route.sheet} arg=${route.arg} />`}
        ${fee.state === 'ending' && route.page === 'home' && !route.sheet && html`<${EndingNotice} daysLeft=${fee.daysLeft} />`}
      </div>
    </div>`;
  };
  return html`<${App.Provider} value=${{ store, saver, model, today, demo, view }}>${screen()}<${Toasts} /><//>`;
}

/** Offers a new version once it has fully arrived, instead of swapping it under someone's hands. */
async function watchForUpdates() {
  if (!('serviceWorker' in navigator) || !document.querySelector('meta[name=build]')) return;
  const registration = await navigator.serviceWorker.register('sw.js');
  const had = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); });
  const offer = (worker) => { if (had && worker) toast(t('upd.text'), () => worker.postMessage('use now'), t('upd.go')); };
  offer(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker.addEventListener('statechange', () => { if (worker.state === 'installed') offer(worker); });
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') registration.update().catch(() => {}); });
}

/** An activation link. The key leaves the address bar at once, and waits in this tab until it has been used. */
function takeInvite() {
  if (location.hash.startsWith(JOIN)) history.replaceState({ depth: 0, invite: location.hash }, '', '#/');
  return history.state?.invite;
}

/** A link opened on a device that already works brings a new key, but never another person's data. */
async function renew(invite) {
  const link = readCode(invite);
  if (!link) return;
  if (!samePlace(link, saver.link)) toast(t('con.other'));
  else if (link.token !== saver.link.token) await saver.connect(link).then(() => toast(t('con.done')), (problem) => toast(errorText(problem)));
}

const query = new URLSearchParams(location.search);
const demo = query.has('demo') ? await import('./demo.js') : null;
const store = await Store.open(demo ? 'mahalati-demo' : 'mahalati');
const saver = new Saver(store);
const asked = languages.find((l) => l.id === query.get(demo ? 'demo' : 'lang'))?.id;
if (asked || demo) await store.setMeta('lang', asked ?? 'ar');
const invite = demo ? null : takeInvite();
if (demo) await demo.fillDemo(store, store.meta.get('lang'));
else {
  if (query.has('lang')) history.replaceState(history.state, '', location.pathname + location.hash);
  const windows = new BroadcastChannel('mahalati');
  store.onWrite = () => windows.postMessage('changed');
  windows.onmessage = () => store.reload();
  saver.start();
}
render(html`<${Root} store=${store} saver=${saver} demo=${demo} invite=${invite} />`, document.getElementById('app'));
document.documentElement.dataset.ready = '';
if (invite && saver.link) renew(invite);
addEventListener('hashchange', () => { if (location.hash.startsWith(JOIN)) location.reload(); });
watchForUpdates();
