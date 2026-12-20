// Keeps the app itself on the device, so it opens without internet. Records and photos are not here:
// they live in the device's database. tools/build.mjs fills in the two lists and the build name.

const BUILD = '__BUILD__';
const FILES = __FILES__; // everything needed to open and use the app
const LATER = __LATER__; // the map code, kept once a map has been opened
const CACHE = `mahalati-${BUILD}`;
const home = new URL('index.html', location).href;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    await (await caches.open(CACHE)).addAll(FILES.map((name) => new Request(name, { cache: 'reload' })));
    await self.skipWaiting(); // the next opening uses this version, even while another window still shows the old one
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('mahalati-') && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});

const known = new Set([...FILES, ...LATER].map((name) => new URL(name, location).pathname));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  const isPage = request.mode === 'navigate';
  if (!isPage && !known.has(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const kept = await cache.match(isPage ? home : request, { ignoreSearch: true });
    if (kept) return kept;
    const fresh = await fetch(request);
    if (fresh.ok && !isPage) await cache.put(request, fresh.clone());
    return fresh;
  })());
});
