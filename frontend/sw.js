/* LavKare PWA — shell cache + Web Push
 * v5: network-first for HTML/navigation so homepage is never stuck on an old /→/login redirect.
 */
const CACHE = 'lavkare-shell-v5';
const PRECACHE = [
  '/assets/legal.css',
  '/assets/landing.css',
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
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function isDocumentRequest(req, url) {
  if (req.mode === 'navigate') return true;
  const accept = req.headers.get('accept') || '';
  if (accept.includes('text/html')) return true;
  const p = url.pathname;
  if (p === '/' || p.endsWith('/') || p.endsWith('.html')) return true;
  // Pretty legal URLs without .html
  if (/^\/(privacy|terms|refund|contact|disclaimer)\/?$/.test(p)) return true;
  return false;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.hostname.startsWith('api.')) return;

  // HTML / navigations: always prefer network so marketing + KYC pages stay fresh
  if (isDocumentRequest(req, url)) {
    event.respondWith(
      fetch(req)
        .then((res) => res)
        .catch(() => caches.match(req).then((c) => c || caches.match('/')))
    );
    return;
  }

  // Static assets: cache-first with background refresh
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
