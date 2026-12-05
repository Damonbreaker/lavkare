/* LavKare PWA — shell cache + Web Push */
const CACHE = 'lavkare-shell-v3';
const PRECACHE = [
  '/',
  '/login/',
  '/patient/',
  '/doctor/',
  '/coordinator/',
  '/privacy.html',
  '/terms.html',
  '/disclaimer.html',
  '/contact.html',
  '/refund.html',
  '/assets/legal.css',
  '/assets/legal-entity.js',
  '/assets/patient-portal.css',
  '/assets/patient-portal.js',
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
  if (url.hostname.startsWith('api.')) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (res && res.ok && (url.pathname.startsWith('/assets/') || url.pathname.endsWith('.webmanifest') || url.pathname.endsWith('.html'))) {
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

self.addEventListener('push', (event) => {
  let data = { title: 'LavKare', body: 'You have an update', url: '/', tag: 'lavkare' };
  try {
    if (event.data) data = Object.assign(data, event.data.json());
  } catch (_) {
    try { data.body = event.data.text(); } catch (__) {}
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'LavKare', {
      body: data.body || '',
      icon: '/assets/icon-192.png',
      badge: '/assets/favicon.svg',
      tag: data.tag || 'lavkare',
      data: { url: data.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});
