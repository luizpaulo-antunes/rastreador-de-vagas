const CACHE_NAME = 'minhas-vagas-v17';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=17',
  './app.js?v=17',
  './profile-data.js?v=17',
  './auth-utils.js?v=17',
  './job-metrics.js?v=17',
  './job-pipeline.js?v=17',
  './resume-utils.js?v=17',
  './resume-service.js?v=17',
  './resume-library.js?v=17',
  './profile-service.js?v=17',
  './user-storage.js?v=17',
  './resume-pdf.js?v=17',
  './user-profile.js?v=17',
  './account-isolation.js?v=17',
  './cover-letter.js?v=17',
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
