/**
 * DE·TR Kartlar — Offline-First Service Worker
 * - Aynı kaynaklı tüm uygulama dosyalarını önbellekler (çevrimdışı anlık açılış)
 * - Google Apps Script ve harici API isteklerini her zaman ağdan geçirir
 */

const CACHE_NAME = 'detr-kartlar-v3';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './styles/tokens.css',
  './styles/main.css',
  './data/sample-data.js',
  './js/app.js',
  './js/db.js',
  './js/icons.js',
  './js/srs.js',
  './js/sync.js',
  './js/tts.js',
  './js/utils.js',
  './js/views/home.js',
  './js/views/study.js',
  './js/views/cards.js',
  './js/views/stats.js',
  './js/views/settings.js',
  './icons/icon.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './apps-script/Code.gs',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Google Apps Script / harici API isteklerini önbellekleme
  if (
    url.hostname.includes('script.google.com') ||
    url.hostname.includes('script.googleusercontent.com')
  ) {
    event.respondWith(fetch(req));
    return;
  }

  // Harici fontlar için ağ-öncelikli, çevrimdışıyken önbellek
  if (url.origin !== self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req))
    );
    return;
  }

  // İkon/görsel dosyaları cache-first, kod/arayüz dosyaları network-first + offline fallback
  const isStaticBinary = /\.(png|jpg|jpeg|svg|webp|ico)$/i.test(url.pathname);
  if (isStaticBinary) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
          }
          return res;
        });
      })
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') return caches.match('./index.html');
        })
      )
  );
});
