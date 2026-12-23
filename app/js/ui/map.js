// The map of all shops, the small map on a shop's page, and choosing where a shop is.

import { html, useState, useEffect, useLayoutEffect, useRef } from '../../vendor/preact.js';
import { Icon, IconButton, Sheet, Field, useApp, useBusy, toast } from './parts.js';
import { Status, statusOf, typeIcon } from './shop-bits.js';
import { icons } from './icons.js';
import { place, readPlace, directionsLink } from '../geo.js';
import { typesOf } from '../model.js';
import { back } from '../router.js';
import { t, lang } from '../i18n.js';

const IRAQ = { center: [44.1, 35.4], zoom: 5.4 };
const STYLE = { day: 'https://tiles.openfreemap.org/styles/positron', night: 'https://tiles.openfreemap.org/styles/fiord' };
const theme = () => document.documentElement.dataset.theme;

let library;
/** The map code is large, so it loads only when a map is first shown. */
function loadLibrary() {
  library ??= Promise.all([
    import('../../vendor/maplibre-gl.mjs'),
    new Promise((done, fail) => {
      const css = document.createElement('link');
      Object.assign(css, { rel: 'stylesheet', href: 'vendor/maplibre-gl.css', onload: done, onerror: fail });
      document.head.prepend(css); // first, so the app's own styles win
    }),
  ]).then(([lib]) => lib, (error) => { library = null; throw error; });
  return library;
}

/** Street names in the app's language where the map has them. It has no Sorani, so local names stay. */
const NAMES = {
  ar: ['coalesce', ['get', 'name:ar'], ['get', 'name']],
  ckb: ['coalesce', ['get', 'name'], ['get', 'name:ar']],
  en: ['coalesce', ['get', 'name:en'], ['get', 'name:latin'], ['get', 'name']],
};

async function makeMap(container, options) {
  const { Map, AttributionControl } = await loadLibrary();
  const map = new Map({
    container, style: STYLE[theme()] ?? STYLE.day, attributionControl: false, dragRotate: false, pitchWithRotate: false,
    locale: { 'NavigationControl.ZoomIn': '+', 'NavigationControl.ZoomOut': '-', 'AttributionControl.ToggleAttribution': 'OpenStreetMap' },
    ...options,
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new AttributionControl({ compact: true }), 'bottom-left');
  map.on('style.load', () => {
    for (const layer of map.getStyle().layers) {
      if (layer.type !== 'symbol' || !JSON.stringify(layer.layout?.['text-field'] ?? '').includes('name')) continue;
      map.setLayoutProperty(layer.id, 'text-field', NAMES[lang()]);
      // The night style writes its names almost in the colour of the ground.
      if (theme() === 'night') {
        map.setPaintProperty(layer.id, 'text-color', '#dbe5f7');
        map.setPaintProperty(layer.id, 'text-halo-color', '#18233c');
        map.setPaintProperty(layer.id, 'text-halo-width', 1.4);
      }
    }
  });
  // The credit line folds into its (i) button: at once on a small map, after a few seconds on a large one.
  map.once('load', () => setTimeout(() => {
    const credit = container.querySelector('.maplibregl-ctrl-attrib');
    credit?.classList.remove('maplibregl-compact-show');
    credit?.removeAttribute('open');
  }, options.interactive === false ? 0 : 6000));
  return map;
}

/** Builds a map once the box is on screen, and takes it down with it. */
function useMap(box, options, { whenVisible = false } = {}) {
  const [map, setMap] = useState(null);
  const [failed, setFailed] = useState(!navigator.onLine);
  useEffect(() => {
    let made, gone = false;
    const start = () => {
      if (gone || made) return;
      setFailed(false);
      makeMap(box.current, options).then((m) => {
        if (gone) { m.remove(); return; }
        made = m;
        m.on('error', () => { if (!m.isStyleLoaded()) setFailed(true); });
        setMap(m);
      }).catch(() => setFailed(true));
    };
    const retry = () => { if (made) { made.remove(); made = null; setMap(null); } start(); };
    let eye;
    if (whenVisible) {
      eye = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { eye.disconnect(); start(); } }, { rootMargin: '200px' });
      eye.observe(box.current);
    } else start();
    addEventListener('online', retry);
    return () => { gone = true; eye?.disconnect(); removeEventListener('online', retry); made?.remove(); };
  }, []);
  return [map, failed];
}

/** The map moves the outer element, so the drop shape is turned on an inner one. */
function pinElement(row, store, today) {
  const spot = document.createElement('button');
  spot.type = 'button';
  spot.className = 'pin-spot';
  spot.setAttribute('aria-label', row.shop.name);
  const pin = document.createElement('span');
  pin.className = `pin ${statusOf({ ...row, today }).tone}`;
  const thumb = row.photos[0] && store.thumbs.get(row.photos[0].id)?.thumb;
  if (thumb) pin.append(Object.assign(new Image(), { src: thumb, alt: '' }));
  else pin.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${icons[typeIcon(row.shop.type)]}</svg>`;
  spot.append(pin);
  return spot;
}

/** Under a place's name: who rents it, or that the owner of the app does. */
const whose = (row) => (row.renting ? t('mine.tag') : row.tenancy?.name ?? t('st.vacant'));

export function MapPage({ sheet }) {
  const { model, store, today, view } = useApp();
  const box = useRef();
  const fitted = useRef(false);
  const [map, failed] = useMap(box, IRAQ);
  const [chosen, setChosen] = useState(null);
  const everywhere = [...model.rows, ...model.renting];
  const placed = everywhere.filter((r) => r.shop.geo);
  const missing = everywhere.filter((r) => !r.shop.geo);

  useEffect(() => {
    if (!map) return undefined;
    let pins = [], gone = false;
    loadLibrary().then(({ Marker, LngLatBounds, NavigationControl }) => {
      if (gone) return;
      pins = placed.map((row) => {
        const element = pinElement(row, store, today);
        element.addEventListener('click', (event) => { event.stopPropagation(); setChosen(row.shop.id); });
        return new Marker({ element, anchor: 'bottom' }).setLngLat([row.shop.geo.lng, row.shop.geo.lat]).addTo(map);
      });
      if (fitted.current) return;
      fitted.current = true;
      map.addControl(new NavigationControl({ showCompass: false }), 'top-left');
      map.on('click', () => setChosen(null));
      if (placed.length) {
        const bounds = new LngLatBounds();
        for (const { shop } of placed) bounds.extend([shop.geo.lng, shop.geo.lat]);
        map.fitBounds(bounds, { padding: { top: 120, bottom: 160, left: 60, right: 60 }, maxZoom: 16, animate: false });
      }
    });
    return () => { gone = true; for (const pin of pins) pin.remove(); };
  }, [map, model]);

  const row = chosen && model.byId.get(chosen);
  return html`<main id="main" class="map-page">
    <h1 class="sr">${t('tab.map')}</h1>
    <div class="map-box" ref=${box}></div>
    ${missing.length > 0 && html`<a class="chip map-missing" href="#/map/missing"><${Icon} name="map-pin-off" />${t('map.missing', { n: missing.length })}</a>`}
    ${failed ? html`<p class="map-note"><${Icon} name="cloud-off" />${t('map.offline')}</p>`
      : !placed.length && html`<div class="map-note"><b>${t('map.none')}</b><p>${t('map.noneBody')}</p></div>`}
    ${row && html`<section class="map-card">
      <div><b>${row.shop.name}</b><p class="quiet">${whose(row)}</p><${Status} status=${statusOf({ ...row, today, view })} /></div>
      <div class="pair"><a class="btn primary" href=${`#/shop/${row.shop.id}`}>${t('map.open')}</a>
      <a class="btn" href=${directionsLink(row.shop.geo)} target="_blank" rel="noopener"><${Icon} name="navigation" />${t('map.go')}</a></div>
    </section>`}
    ${sheet === 'missing' && html`<${Sheet} title=${t('map.missing', { n: missing.length })} onClose=${() => back('/map')}>
      <ul class="list">${missing.map((row) => [row.shop, whose(row)]).map(([shop, who]) => html`<li key=${shop.id}><a class="line" href=${`#/shop/${shop.id}/place`}>
        <span class="line-text"><b>${shop.name}</b><small>${who}</small></span><span class="line-end"><${Icon} name="map-pin-plus" /></span></a></li>`)}</ul>
    <//>`}
  </main>`;
}

function Pin({ row }) {
  const thumb = row.photos[0] && useApp().store.thumbs.get(row.photos[0].id)?.thumb;
  return html`<span class="pin paid lone">${thumb ? html`<img src=${thumb} alt="" />` : html`<${Icon} name=${typeIcon(row.shop.type)} />`}</span>`;
}

export function MiniMap({ row }) {
  const { geo } = row.shop;
  const box = useRef();
  const center = [geo.lng, geo.lat];
  const [map, failed] = useMap(box, { center, zoom: 15, interactive: false }, { whenVisible: true });
  useEffect(() => { map?.jumpTo({ center }); }, [map, geo.lng, geo.lat]);
  return html`<div class="mini-map"><div class="map-box" ref=${box}></div><${Pin} row=${row} />${failed && html`<p class="map-note">${t('map.offline')}</p>`}</div>`;
}

/** The map moves under a pin fixed in the middle. Standing in the shop works even with no internet. */
export function PlacePicker({ row }) {
  const { store, model } = useApp();
  const { shop } = row;
  const type = typesOf(row).shop;
  const dialog = useRef();
  const box = useRef();
  const neighbour = [...model.rows, ...model.renting].find((r) => r.shop.geo)?.shop.geo;
  const start = shop.geo ?? neighbour;
  const [map, failed] = useMap(box, start ? { center: [start.lng, start.lat], zoom: shop.geo ? 17 : 13 } : IRAQ);
  const [spot, setSpot] = useState(shop.geo ?? null);
  const [note, setNote] = useState(null);
  const [looking, setLooking] = useState(false);
  const [busy, run] = useBusy();
  const close = () => back(`/shop/${shop.id}`);

  useLayoutEffect(() => { dialog.current.showModal(); return () => dialog.current?.close(); }, []);
  useEffect(() => {
    if (!map) return;
    map.on('moveend', (event) => {
      const { lng, lat } = map.getCenter();
      setSpot(place(lat, lng));
      if (event.originalEvent) setNote(null);
    });
  }, [map]);

  const moveTo = (to) => { setSpot(to); map?.flyTo({ center: [to.lng, to.lat], zoom: 17, duration: 900 }); };
  const here = () => {
    setLooking(true);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setLooking(false);
      setNote({ text: t('map.accuracy', { m: Math.round(coords.accuracy) }) });
      moveTo(place(coords.latitude, coords.longitude));
    }, () => { setLooking(false); setNote({ bad: true, text: t('map.denied') }); }, { enableHighAccuracy: true, timeout: 20000 });
  };
  const paste = (event) => {
    const found = readPlace(event.target.value);
    if (found) { setNote(null); moveTo(found); } else setNote(event.target.value.trim() ? { bad: true, text: t('map.badPaste') } : null);
  };
  const save = (geo, text) => run(async () => {
    const before = shop.geo ?? null;
    await store.save([{ type, id: shop.id, patch: { geo } }]);
    close();
    toast(text, geo ? undefined : () => store.save([{ type, id: shop.id, patch: { geo: before } }]));
  });

  return html`<dialog ref=${dialog} class="place" aria-label=${t('shop.place')} onCancel=${(event) => { event.preventDefault(); close(); }}>
    <header class="sheet-head"><h2>${shop.name}</h2><${IconButton} icon="x" label=${t('close')} onClick=${close} /></header>
    <div class="place-map"><div class="map-box" ref=${box}></div>${!failed && html`<${Pin} row=${row} />`}${failed && html`<p class="map-note"><${Icon} name="cloud-off" />${t('map.offline')}</p>`}</div>
    <div class="place-tools">
      ${note ? html`<p class=${note.bad ? 'field-error' : 'quiet'} role="status"><${Icon} name=${note.bad ? 'alert-triangle' : 'current-location'} />${note.text}</p>` : html`<p class="quiet">${t('map.hint')}</p>`}
      <button type="button" class="btn" onClick=${here} disabled=${looking}><${Icon} name=${looking ? 'loader-2' : 'current-location'} />${looking ? t('map.looking') : t('map.here')}</button>
      <${Field} label=${t('map.paste')}><input type="text" dir="ltr" autocomplete="off" placeholder="33.31, 44.36" onInput=${paste} /><//>
      <div class="pair">
        ${shop.geo && html`<button type="button" class="btn danger" disabled=${busy} onClick=${() => save(null, t('map.removed'))}><${Icon} name="trash" />${t('map.remove')}</button>`}
        <button type="button" class="btn primary grow" disabled=${busy || !spot} onClick=${() => save(spot, t('map.saved'))}><${Icon} name="check" />${t('map.save')}</button>
      </div>
    </div>
  </dialog>`;
}
