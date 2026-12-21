// Turns a camera picture into what the app keeps: one clear photo and one small preview.

import { newId } from './records.js';

const FULL = 1600;
const SMALL = 420;

async function decode(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function draw(image, longest) {
  const scale = Math.min(1, longest / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff'; // a see-through picture, like a logo, would turn black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Saves each photo as soon as it is ready, so stopping halfway keeps the ones already done. */
export async function addPhotos(store, shopId, files) {
  let order = Math.max(0, ...store.all('photo').filter((p) => p.shopId === shopId).map((p) => p.order ?? 0));
  const failed = [];
  for (const file of files) {
    try {
      const image = await decode(file);
      const blob = await new Promise((done) => { draw(image, FULL).toBlob(done, 'image/jpeg', 0.8); });
      const id = newId();
      const taken = file.lastModified || Date.now();
      await store.save(
        [{ type: 'photo', id, patch: { shopId, order: ++order, takenAt: taken } }],
        [{ id, data: await blob.arrayBuffer(), thumb: draw(image, SMALL).toDataURL('image/jpeg', 0.72) }],
      );
    } catch (error) {
      console.error(error);
      failed.push(file.name);
    }
  }
  return failed;
}
