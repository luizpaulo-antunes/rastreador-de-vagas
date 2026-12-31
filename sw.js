const CACHE_NAME = 'minhas-vagas-v64';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=58',
  './app.js?v=64',
  './job-posting-record.js?v=64',
  './job-companies.js?v=63',
  './job-records.js?v=63',
  './profile-data.js?v=33',
  './job-import.js?v=64',
  './job-discovery.js?v=64',
  './job-discovery-ui.js?v=64',
  './job-catalogs.js?v=64',
  './auth-utils.js?v=18',
  './job-sync.js?v=64',
  './job-dates.js?v=23',
  './experience-years.js?v=27',
  './job-metrics.js?v=63',
  './job-email.js?v=33',
  './job-pipeline.js?v=63',
  './job-results.js?v=63',
  './resume-utils.js?v=18',
  './resume-service.js?v=18',
  './resume-library.js?v=18',
  './profile-service.js?v=18',
  './user-storage.js?v=25',
  './resume-pdf.js?v=18',
  './user-profile.js?v=61',
  './account-isolation.js?v=18',
  './cover-letter.js?v=18',
  './posting-check.js?v=64',
  './job-review.js?v=63',
  './eligibility.js?v=1',
  './linkedin-skills.js?v=1',
  './resume-match.js?v=1',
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
