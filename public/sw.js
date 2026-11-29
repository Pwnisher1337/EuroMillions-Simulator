const CACHE_NAME = 'em-swiss-sim-v3';
// Every deploy adds new hashed files under assets/ to the same cache. Keep only
// the most recent ones; the cache lists keys in insertion order, so the oldest go
// first. The page shell (index.html etc.) is never trimmed.
const MAX_ASSETS = 40;

function trimCache(cache) {
  return cache.keys().then((keys) => {
    const assets = keys.filter((k) => new URL(k.url).pathname.includes('/assets/'));
    const excess = assets.length - MAX_ASSETS;
    if (excess <= 0) return undefined;
    return Promise.all(assets.slice(0, excess).map((k) => cache.delete(k)));
  });
}
const PRECACHE_ASSETS = ['./', './index.html', './favicon.svg', './manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => undefined);
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ||
        fetch(req).then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches
              .open(CACHE_NAME)
              .then((c) => c.put(req, clone).then(() => trimCache(c)))
              .catch(() => undefined);
          }
          return res;
        })
    )
  );
});
