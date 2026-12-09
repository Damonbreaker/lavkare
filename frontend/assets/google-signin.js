/**
 * LavKare Google Sign-In via Google Identity Services (GIS).
 * Zero monthly cost — uses the public Web Client ID + ID token verification on the API.
 * Equivalent UX to @react-oauth/google for this static Pages frontend.
 */
(function (root) {
  let clientId = '';
  let gisReady = null;
  let available = false;

  function loadGisScript() {
    if (root.google && root.google.accounts && root.google.accounts.id) {
      return Promise.resolve();
    }
    if (gisReady) return gisReady;
    gisReady = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Failed to load Google Identity Services'));
      document.head.appendChild(s);
    });
    return gisReady;
  }

  async function init() {
    try {
      if (root.LK_GOOGLE_CLIENT_ID) clientId = String(root.LK_GOOGLE_CLIENT_ID).trim();
      if (!clientId && root.LavKareAPI) {
        const cfg = await root.LavKareAPI.getAuthConfig().catch(() => null)
          || await root.LavKareAPI.getPublicConfig().catch(() => null);
        if (cfg && (cfg.googleClientId || cfg.googleSignInAvailable)) {
          clientId = String(cfg.googleClientId || '').trim();
          available = !!(cfg.googleSignInAvailable || cfg.available) && !!clientId;
        }
      }
      if (!clientId) {
        available = false;
        return { available: false };
      }
      await loadGisScript();
      available = true;
      return { available: true, clientId };
    } catch (_) {
      available = false;
      return { available: false };
    }
  }

  function renderButton(container, opts) {
    const el = typeof container === 'string' ? document.querySelector(container) : container;
    if (!el || !available || !clientId || !(root.google && root.google.accounts)) {
      if (el) el.innerHTML = '';
      return false;
    }
    el.innerHTML = '';
    const width = Math.min(el.clientWidth || 320, 400);
    root.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        if (typeof opts.onCredential === 'function') {
          opts.onCredential(response.credential, response);
        }
      },
      auto_select: false,
      cancel_on_tap_outside: true,
      context: opts.context || 'signin',
      ux_mode: 'popup',
    });
    root.google.accounts.id.renderButton(el, {
      type: 'standard',
      theme: opts.theme || 'outline',
      size: opts.size || 'large',
      text: opts.text || 'continue_with',
      shape: opts.shape || 'rectangular',
      logo_alignment: 'left',
      width,
    });
    return true;
  }

  async function handleCredential(credential, extra) {
    if (!root.LavKareAPI) throw new Error('API client missing');
    return root.LavKareAPI.googleSignIn(Object.assign({ credential }, extra || {}));
  }

  function promptPhoneModal({ title, onSave }) {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;z-index:9999;padding:16px';
      overlay.innerHTML = `
        <div style="width:min(420px,100%);background:#fff;border-radius:16px;padding:20px;box-shadow:0 20px 50px rgba(15,23,42,.2);font-family:inherit">
          <h2 style="margin:0 0 8px;font-size:18px;color:#0D5C5C">${title || 'Add your mobile number'}</h2>
          <p style="margin:0 0 12px;font-size:13px;color:#475569;line-height:1.45">Doctors need a contact number for OPD and Cashfree checkout. No OTP required.</p>
          <label style="display:block;font-size:12px;font-weight:650;color:#64748B;margin-bottom:4px">10-digit Indian mobile</label>
          <input id="lkPhonePromptInput" type="tel" inputmode="numeric" maxlength="10" placeholder="98XXXXXXXX"
            style="width:100%;min-height:44px;border:1px solid #CBD5E1;border-radius:12px;padding:10px 12px;font:inherit;margin-bottom:8px">
          <div id="lkPhonePromptErr" style="color:#B8001A;font-size:12px;min-height:16px;margin-bottom:8px"></div>
          <div style="display:flex;gap:8px;justify-content:flex-end">
            <button type="button" id="lkPhonePromptSkip" style="min-height:42px;border:1px solid #CBD5E1;border-radius:10px;padding:0 14px;background:#fff;font:inherit;cursor:pointer">Later</button>
            <button type="button" id="lkPhonePromptSave" style="min-height:42px;border:0;border-radius:10px;padding:0 14px;background:#0D5C5C;color:#fff;font:inherit;font-weight:700;cursor:pointer">Save</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
      const input = overlay.querySelector('#lkPhonePromptInput');
      const err = overlay.querySelector('#lkPhonePromptErr');
      const close = (value) => {
        overlay.remove();
        resolve(value);
      };
      overlay.querySelector('#lkPhonePromptSkip').onclick = () => close(null);
      overlay.querySelector('#lkPhonePromptSave').onclick = async () => {
        const digits = String(input.value || '').replace(/\D/g, '');
        if (!/^[6-9]\d{9}$/.test(digits)) {
          err.textContent = 'Enter a valid 10-digit mobile starting with 6–9';
          return;
        }
        try {
          if (typeof onSave === 'function') await onSave(digits);
          close(digits);
        } catch (e) {
          err.textContent = e.message || 'Could not save phone';
        }
      };
      input.focus();
    });
  }

  root.LavKareGoogleSignIn = {
    init,
    renderButton,
    handleCredential,
    promptPhoneModal,
    isAvailable: () => available,
    getClientId: () => clientId,
  };
})(typeof window !== 'undefined' ? window : globalThis);
