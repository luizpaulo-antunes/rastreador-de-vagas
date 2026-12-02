const CACHE_NAME = 'minhas-vagas-v10';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=10',
  './app.js?v=10',
  './profile-data.js?v=10',
  './auth-utils.js?v=10',
  './job-metrics.js?v=10',
  './config.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './resumes/Luiz_Paulo_Antunes_CV_PTBR.pdf',
  './resumes/Luiz_Paulo_Antunes_Resume_EN.pdf',
  './resumes/Luiz_Paulo_Antunes_Resume_EN_BairesDev_Playwright.pdf'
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
