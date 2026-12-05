/**
 * LavKare PWA install helper — Android/Chrome beforeinstallprompt + iOS Add to Home Screen guide.
 */
(function (root) {
  'use strict';

  let deferredPrompt = null;
  let iosGuideOpen = false;

  function isIos() {
    const ua = root.navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (root.navigator.platform === 'MacIntel' && root.navigator.maxTouchPoints > 1);
  }

  function isStandalone() {
    return root.matchMedia('(display-mode: standalone)').matches
      || root.navigator.standalone === true
      || (root.location.search || '').includes('source=pwa');
  }

  function ensureStyles() {
    if (document.getElementById('lkPwaStyles')) return;
    const s = document.createElement('style');
    s.id = 'lkPwaStyles';
    s.textContent = `
      .lk-pwa-bar{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:60;
        display:flex;gap:10px;align-items:center;justify-content:space-between;padding:12px 14px;border-radius:14px;
        background:rgba(255,255,255,.96);border:1px solid rgba(11,110,121,.18);box-shadow:0 10px 30px rgba(15,23,42,.12);
        font-family:DM Sans,system-ui,sans-serif}
      .lk-pwa-bar strong{display:block;font-size:14px;color:#0F172A}
      .lk-pwa-bar span{display:block;font-size:12px;color:#64748B;margin-top:2px}
      .lk-pwa-bar .lk-pwa-actions{display:flex;gap:8px;flex:none}
      .lk-pwa-bar button{border:0;border-radius:10px;padding:8px 12px;font-weight:700;font-size:13px;cursor:pointer}
      .lk-pwa-bar .lk-pwa-install{background:#0B6E79;color:#fff}
      .lk-pwa-bar .lk-pwa-dismiss{background:#F1F5F7;color:#334155}
      .lk-pwa-guide{position:fixed;inset:0;z-index:70;background:rgba(15,23,42,.55);display:flex;align-items:flex-end;justify-content:center;padding:16px}
      .lk-pwa-guide .box{background:#fff;border-radius:16px 16px 12px 12px;padding:18px;max-width:420px;width:100%;font-family:DM Sans,system-ui,sans-serif}
      .lk-pwa-guide h3{margin:0 0 8px;font-size:18px}
      .lk-pwa-guide p,.lk-pwa-guide ol{margin:0 0 10px;color:#475569;font-size:14px;line-height:1.45}
      .lk-pwa-guide ol{padding-left:18px}
      @media (max-width:720px){.lk-pwa-bar{bottom:calc(72px + env(safe-area-inset-bottom,0px))}}
    `;
    document.head.appendChild(s);
  }

  function dismissBar() {
    try { localStorage.setItem('lavkare-pwa-dismissed', String(Date.now())); } catch (_) {}
    const el = document.getElementById('lkPwaBar');
    if (el) el.remove();
  }

  function recentlyDismissed() {
    try {
      const t = Number(localStorage.getItem('lavkare-pwa-dismissed') || 0);
      return t && (Date.now() - t) < 7 * 24 * 3600 * 1000;
    } catch (_) { return false; }
  }

  function showBar(mode) {
    if (isStandalone() || recentlyDismissed()) return;
    ensureStyles();
    if (document.getElementById('lkPwaBar')) return;
    const bar = document.createElement('div');
    bar.id = 'lkPwaBar';
    bar.className = 'lk-pwa-bar';
    bar.innerHTML = `
      <div>
        <strong>Install LavKare</strong>
        <span>${mode === 'ios' ? 'Add to Home Screen for faster access' : 'Install the app on your phone'}</span>
      </div>
      <div class="lk-pwa-actions">
        <button type="button" class="lk-pwa-dismiss" data-pwa="dismiss">Not now</button>
        <button type="button" class="lk-pwa-install" data-pwa="install">${mode === 'ios' ? 'How to' : 'Install App'}</button>
      </div>`;
    document.body.appendChild(bar);
    bar.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-pwa]');
      if (!btn) return;
      const act = btn.getAttribute('data-pwa');
      if (act === 'dismiss') return dismissBar();
      if (act === 'install') {
        if (mode === 'ios') return showIosGuide();
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        try { await deferredPrompt.userChoice; } catch (_) {}
        deferredPrompt = null;
        dismissBar();
      }
    });
  }

  function showIosGuide() {
    if (iosGuideOpen) return;
    iosGuideOpen = true;
    ensureStyles();
    const wrap = document.createElement('div');
    wrap.className = 'lk-pwa-guide';
    wrap.innerHTML = `
      <div class="box">
        <h3>Add LavKare to Home Screen</h3>
        <ol>
          <li>Tap the <strong>Share</strong> button in Safari.</li>
          <li>Scroll and choose <strong>Add to Home Screen</strong>.</li>
          <li>Tap <strong>Add</strong> — LavKare opens like an app.</li>
        </ol>
        <p>This uses the same LavKare logo you see in the webapp.</p>
        <button type="button" class="lk-pwa-install" data-pwa="close" style="width:100%">Got it</button>
      </div>`;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap || e.target.getAttribute('data-pwa') === 'close') {
        wrap.remove();
        iosGuideOpen = false;
        dismissBar();
      }
    });
  }

  function registerSw() {
    if (!('serviceWorker' in root.navigator)) return;
    root.navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }

  function ensureHeadLinks() {
    if (!document.querySelector('link[rel="manifest"][href="/manifest.webmanifest"]')) {
      const m = document.createElement('link');
      m.rel = 'manifest';
      m.href = '/manifest.webmanifest';
      document.head.appendChild(m);
    }
    if (!document.querySelector('link[rel="apple-touch-icon"]')) {
      const a = document.createElement('link');
      a.rel = 'apple-touch-icon';
      a.href = '/icons/apple-touch-icon.png';
      document.head.appendChild(a);
    }
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    if (!meta.content) meta.content = '#0B6E79';
  }

  root.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    showBar('android');
  });

  root.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    dismissBar();
  });

  function init() {
    ensureHeadLinks();
    registerSw();
    if (isIos() && !isStandalone()) showBar('ios');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  root.LavKarePwa = { showBar, showIosGuide, isStandalone };
})(window);
