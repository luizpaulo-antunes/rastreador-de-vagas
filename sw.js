const CACHE_NAME = 'minhas-vagas-v16';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=16',
  './app.js?v=16',
  './profile-data.js?v=16',
  './auth-utils.js?v=16',
  './job-metrics.js?v=16',
  './job-pipeline.js?v=16',
  './resume-utils.js?v=16',
  './resume-service.js?v=16',
  './resume-library.js?v=16',
  './profile-service.js?v=16',
  './user-storage.js?v=16',
  './resume-pdf.js?v=16',
  './user-profile.js?v=16',
  './account-isolation.js?v=16',
  './cover-letter.js?v=16',
  './config.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.location.origin)) return;
  event.respondWith(fetch(event.request).then(response => {
    const copy = response.clone();
    caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
    return response;
  }).catch(() => caches.match(event.request).then(cached => cached || caches.match('./index.html'))));
});
