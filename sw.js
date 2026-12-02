const CACHE_NAME = 'minhas-vagas-v14';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=14',
  './app.js?v=14',
  './profile-data.js?v=14',
  './auth-utils.js?v=14',
  './job-metrics.js?v=14',
  './job-pipeline.js?v=14',
  './resume-utils.js?v=14',
  './resume-service.js?v=14',
  './resume-library.js?v=14',
  './profile-service.js?v=14',
  './user-storage.js?v=14',
  './resume-pdf.js?v=14',
  './user-profile.js?v=14',
  './account-isolation.js?v=14',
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
