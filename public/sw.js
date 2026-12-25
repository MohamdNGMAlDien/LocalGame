// Service worker: lets the game open instantly and work offline after the first visit.
//  * Hashed build files (/assets/...) never change, so they are served from the cache first.
//  * Everything else (the page, manifest, icons) is fetched from the network first, so a new version
//    of the game shows up as soon as you are online; the cached copy is only the fallback.
// If you change this file, bump CACHE so old caches are removed.

const CACHE = 'localgame-v1';
const INDEX = new URL('./', self.location).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.add(INDEX))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('localgame-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const remember = (key, response) => {
  if (response && response.status === 200) {
    const copy = response.clone();
    caches.open(CACHE).then((c) => c.put(key, copy));
  }
  return response;
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // cache: 'no-cache' = always ask the server whether the page changed (GitHub Pages lets browsers keep a page for 10 minutes)
    event.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => remember(INDEX, res)).catch(() => caches.match(INDEX)));
  } else if (url.pathname.includes('/assets/')) {
    event.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => remember(req, res))));
  } else {
    event.respondWith(fetch(req).then((res) => remember(req, res)).catch(() => caches.match(req)));
  }
});
