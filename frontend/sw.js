/* LavKare PWA — static shell cache only
 * v9: icons/manifest; never cache /api, Cashfree, or payment-status.
 */
const CACHE = 'lavkare-shell-v9';
const PRECACHE = [
  '/',
  '/login/',
  '/patient/',
  '/doctor/',
  '/coordinator/',
  '/manifest.webmanifest',
  '/assets/legal.css',
  '/assets/landing.css',
  '/assets/legal-entity.js',
  '/assets/api-client.js',
  '/assets/pwa.js',
  '/assets/lavkare-logo.png',
  '/assets/lavkare-logo-print.png',
  '/assets/lavkare-brand.js',
  '/assets/lavkare-icon.png',
  '/assets/favicon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];

function shouldBypass(url) {
  const p = url.pathname || '';
  if (p.startsWith('/api/') || p.startsWith('/v1/')) return true;
  if (url.hostname.startsWith('api.')) return true;
  if (p.startsWith('/payment-status')) return true;
  if (url.hostname.includes('cashfree.com') || url.hostname.includes('cashfree')) return true;
  if (p.includes('cashfree')) return true;
  return false;
}

function isDocumentRequest(req, url) {
  if (req.mode === 'navigate') return true;
  const accept = req.headers.get('accept') || '';
  if (accept.includes('text/html')) return true;
  const p = url.pathname;
  if (p === '/' || p.endsWith('/') || p.endsWith('.html')) return true;
  if (/^\/(privacy|terms|refund|contact|disclaimer)\/?$/.test(p)) return true;
  return false;
}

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

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }

  // Never intercept API, payment-status, or Cashfree
  if (shouldBypass(url)) return;
  if (url.origin !== self.location.origin) return;

  // HTML: network-first (fresh KYC/legal/portals)
  if (isDocumentRequest(req, url)) {
    event.respondWith(
      fetch(req)
        .then((res) => res)
        .catch(() => caches.match(req).then((c) => c || caches.match('/')))
    );
    return;
  }

  // Static shell assets only: cache-first
  event.respondWith(
    caches.match(req).then((cached) => {
      const fetchPromise = fetch(req)
        .then((res) => {
          if (
            res && res.ok && (
              url.pathname.startsWith('/assets/')
              || url.pathname.startsWith('/icons/')
              || url.pathname.endsWith('.webmanifest')
            )
          ) {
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
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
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
