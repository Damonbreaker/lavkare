/* LavKare PWA service worker — shell cache for offline portals */
const CACHE = 'lavkare-shell-v1';
const PRECACHE = [
  '/',
  '/login/',
  '/patient/',
  '/doctor/',
  '/coordinator/',
  '/assets/app.css',
  '/assets/app.js',
  '/assets/doctor-phase1.css',
  '/assets/doctor-phase1.js',
  '/assets/coordinator-phase2.css',
  '/assets/coordinator-phase2.js',
  '/assets/api-client.js',
  '/assets/aiClinicalHelper.js',
  '/assets/lavkare-logo.svg',
  '/assets/lavkare-icon.svg',
  '/assets/favicon.svg',
  '/assets/icon-192.png',
  '/assets/icon-512.png',
  '/manifest-patient.webmanifest',
  '/manifest-doctor.webmanifest',
  '/manifest-coordinator.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE).catch(() => undefined)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Never cache API calls
  if (url.hostname.startsWith('api.')) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res && res.ok && (url.pathname.startsWith('/assets/') || url.pathname.endsWith('.webmanifest'))) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
