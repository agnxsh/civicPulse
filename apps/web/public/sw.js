const CACHE_NAME = 'civicpulse-pwa-v2';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache
        .addAll([
          '/manifest.json',
          '/favicon.png?v=2',
          '/icon-192.png?v=2',
          '/icon-512.png?v=2',
          '/apple-touch-icon.png?v=2',
        ])
        .catch(() => {}),
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

// Network-first passthrough so live camera, GPS, and API calls always stay fresh
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/') || url.pathname === '/health') return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request)),
  );
});
