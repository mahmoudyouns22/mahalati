// The photos of a shop: a strip to add and browse them, and a full-screen viewer.

import { html, useState, useEffect, useLayoutEffect, useRef } from '../../vendor/preact.js';
import { Icon, IconButton, useApp, useBusy, usePhotoUrl, toast } from './parts.js';
import { addPhotos } from '../photos.js';
import { loadFullPhoto } from '../sync.js';
import { back } from '../router.js';
import { isoDate } from '../dates.js';
import { t, dateLabel } from '../i18n.js';

export function PhotoStrip({ row }) {
  const { store } = useApp();
  const [busy, run] = useBusy();
  const { shop, photos } = row;
  const pick = (event) => {
    const files = [...event.target.files];
    event.target.value = '';
    if (files.length) run(async () => { if ((await addPhotos(store, shop.id, files)).length) toast(t('photo.bad')); });
  };
  return html`<section class="photos" aria-label=${t('shop.photos')}>
    ${!photos.length && html`<p class="quiet">${t('shop.noPhotos')}</p>`}
    <ul class="strip">
      ${photos.map((p, i) => html`<li key=${p.id}><a href=${`#/shop/${shop.id}/photo/${p.id}`} aria-label=${t('photo.of', { n: i + 1, total: photos.length })}>
        <img src=${store.thumbs.get(p.id)?.thumb} alt="" loading="lazy" /></a></li>`)}
      <li class="touch-only"><label class="add-photo" aria-busy=${busy}><input class="sr" type="file" accept="image/*" capture="environment" onChange=${pick} disabled=${busy} />
        <${Icon} name=${busy ? 'loader-2' : 'camera'} /><span>${busy ? t('photo.adding') : t('photo.camera')}</span></label></li>
      <li><label class="add-photo" aria-busy=${busy}><input class="sr" type="file" accept="image/*" multiple onChange=${pick} disabled=${busy} />
        <${Icon} name=${busy ? 'loader-2' : 'photo-plus'} /><span>${busy ? t('photo.adding') : t('photo.file')}</span></label></li>
    </ul>
  </section>`;
}

function Slide({ photo, near }) {
  const { store, saver } = useApp();
  const [lost, setLost] = useState(false);
  const url = usePhotoUrl(() => (near ? loadFullPhoto(store, saver.client, photo.id).then((data) => { setLost(!data); return data; }, () => setLost(true)) : null), near);
  return html`<li class="slide" data-id=${photo.id}>
    <img src=${url ?? store.thumbs.get(photo.id)?.thumb} alt="" class=${url ? '' : 'soft-focus'} />
    ${lost && !url && html`<p>${t('photo.faraway')}</p>`}
  </li>`;
}

export function PhotoViewer({ row, photoId }) {
  const { store } = useApp();
  const { shop, photos } = row;
  const dialog = useRef();
  const track = useRef();
  const [at, setAt] = useState(photoId);
  const close = () => back(`/shop/${shop.id}`);

  useLayoutEffect(() => {
    dialog.current.showModal();
    track.current.querySelector(`[data-id="${photoId}"]`)?.scrollIntoView({ behavior: 'instant', block: 'nearest', inline: 'center' });
    return () => dialog.current?.close();
  }, []);
  useEffect(() => {
    const seen = new IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.isIntersecting) setAt(entry.target.dataset.id);
    }, { root: track.current, threshold: 0.6 });
    for (const slide of track.current.children) seen.observe(slide);
    return () => seen.disconnect();
  }, [photos.length]);

  const index = Math.max(0, photos.findIndex((p) => p.id === at));
  const photo = photos[index];
  if (!photo) return null;
  const step = (n) => track.current.children[index + n]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
  const onKeyDown = (event) => {
    const way = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (way) step(document.documentElement.dir === 'rtl' ? -way : way);
  };
  const remove = async () => {
    await store.remove('photo', photo.id);
    close();
    toast(t('photo.deleted'), () => store.restore('photo', photo.id));
  };
  return html`<dialog ref=${dialog} class="viewer" aria-label=${t('shop.photos')} onCancel=${(event) => { event.preventDefault(); close(); }} onKeyDown=${onKeyDown}>
    <ul class="slides" ref=${track}>${photos.map((p, i) => html`<${Slide} key=${p.id} photo=${p} near=${Math.abs(i - index) <= 1} />`)}</ul>
    <header><${IconButton} icon="x" label=${t('close')} onClick=${close} />
      <p><b>${t('photo.of', { n: index + 1, total: photos.length })}</b><small>${dateLabel(isoDate(new Date(photo.takenAt)))}</small></p></header>
    <footer>
      ${index > 0 && html`<button type="button" class="btn slim" onClick=${() => store.save([{ type: 'photo', id: photo.id, patch: { order: (photos[0].order ?? 0) - 1 } }])}><${Icon} name="star" />${t('photo.first')}</button>`}
      <button type="button" class="btn slim danger" onClick=${remove}><${Icon} name="trash" />${t('delete')}</button>
    </footer>
  </dialog>`;
}
