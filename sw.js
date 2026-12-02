const SCOPE_URL = self.registration.scope;
const SCOPE_PATH = new URL(SCOPE_URL).pathname.replace(/\/?$/, '/');
const CACHE_PREFIX = `infinitealchemy-shell-${SCOPE_PATH}-`;
const CACHE_NAME = `${CACHE_PREFIX}v3`;
const APP_INDEX_URL = new URL('./', SCOPE_URL).href;

const PRECACHE_URLS = [
  './',
  'favicon.svg',
  'favicon.ico',
  'apple-touch-icon.png',
  'pwa-192x192.png',
  'pwa-512x512.png',
  'site.webmanifest',
].map((asset) => new URL(asset, SCOPE_URL).href);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => {
              if (key === CACHE_NAME) return false;
              if (key.startsWith(CACHE_PREFIX)) return true;
              // Clean up legacy root-scoped caches when running at root
              return (
                SCOPE_PATH === '/' &&
                (key === 'infinitealchemy-shell-v1' || key === 'infinitealchemy-shell-v2')
              );
            })
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function shouldBypassCache(pathname) {
  if (!pathname.startsWith(SCOPE_PATH)) {
    return true;
  }
  const relPath = pathname.slice(SCOPE_PATH.length);
  return (
    relPath.startsWith('api/') ||
    relPath.startsWith('@') ||
    relPath.startsWith('node_modules/') ||
    relPath.startsWith('src/')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Only handle same-origin in-scope requests and never cache API or dev-server module routes
  if (url.origin !== self.location.origin || shouldBypassCache(url.pathname)) {
    return;
  }

  // Network-first for HTML page navigations so updates stay fresh
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match(APP_INDEX_URL))),
    );
    return;
  }

  // Stale-while-revalidate for static assets (icons, built JS/CSS bundles)
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    }),
  );
});
