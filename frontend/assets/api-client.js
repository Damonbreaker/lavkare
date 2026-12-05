/**
 * LavKare API client — Cloudflare Pages frontend → Cloud Run API
 * Set window.API_BASE_URL (or window.LK_API_BASE) to override.
 */
(function (root) {
  const TOKEN_KEY = 'lavkare-auth-token';
  const USER_KEY = 'lavkare-auth-user';
  const DEFAULT_PROD = 'https://api.lavkare.in';
  const DEFAULT_LOCAL = 'http://127.0.0.1:8080';

  function detectBase() {
    if (root.API_BASE_URL) return String(root.API_BASE_URL).replace(/\/$/, '');
    if (root.LK_API_BASE) return String(root.LK_API_BASE).replace(/\/$/, '');
    try {
      const saved = localStorage.getItem('lavkare-api-base');
      if (saved) return saved.replace(/\/$/, '');
    } catch (_) {}
    const host = root.location && root.location.hostname;
    if (host === '127.0.0.1' || host === 'localhost') return DEFAULT_LOCAL;
    return DEFAULT_PROD;
  }

  const api = {
    baseUrl: detectBase(),
    getToken() {
      try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (_) { return ''; }
    },
    getUser() {
      try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch (_) { return null; }
    },
    setSession(token, user) {
      localStorage.setItem(TOKEN_KEY, token || '');
      localStorage.setItem(USER_KEY, JSON.stringify(user || null));
    },
    clearSession() {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    },
    isLoggedIn() { return !!this.getToken(); },
    async request(path, opts = {}) {
      const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
      const token = this.getToken();
      if (token) headers.Authorization = 'Bearer ' + token;
      const p = path.startsWith('/') ? path : '/' + path;
      // Prefer /api/* canonical paths
      const normalized = p.startsWith('/v1/') ? '/api/' + p.slice(4) : p;
      const res = await fetch(this.baseUrl + normalized, {
        method: opts.method || 'GET',
        headers,
        body: opts.body != null ? JSON.stringify(opts.body) : undefined,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || ('HTTP ' + res.status));
        err.status = res.status;
        err.data = data;
        throw err;
      }
      return data;
    },
    login(email, password) {
      return this.request('/api/auth/login', { method: 'POST', body: { email, password } }).then((data) => {
        this.setSession(data.token, data.user);
        return data;
      });
    },
    me() { return this.request('/api/auth/me'); },
    getClinicState() { return this.request('/api/clinic/state'); },
    putClinicState(payload) { return this.request('/api/clinic/state', { method: 'PUT', body: payload }); },
    listAppointments() { return this.request('/api/appointments'); },
    upsertAppointment(a) { return this.request('/api/appointments', { method: 'POST', body: a }); },
    patchAppointment(id, patch) { return this.request('/api/appointments/' + encodeURIComponent(id), { method: 'PATCH', body: patch }); },
    listBookingRequests() { return this.request('/api/booking-requests'); },
    upsertBookingRequest(r) { return this.request('/api/booking-requests', { method: 'POST', body: r }); },
    patchBookingRequest(id, patch) { return this.request('/api/booking-requests/' + encodeURIComponent(id), { method: 'PATCH', body: patch }); },
    savePrescription(rx) { return this.request('/api/prescriptions', { method: 'POST', body: rx }); },
    clinicalAi(body) { return this.request('/api/clinical-ai', { method: 'POST', body }); },
  };

  api.requireRole = function requireRole(roles, opts) {
    const allow = Array.isArray(roles) ? roles : [roles];
    const user = this.getUser();
    const token = this.getToken();
    const bypass = !!(opts && opts.allowOfflineDemo) && (root.location.hostname === '127.0.0.1' || root.location.hostname === 'localhost');
    if ((!token || !user || !allow.includes(user.role)) && !bypass) {
      const next = encodeURIComponent((root.location.pathname || '/') + (root.location.search || ''));
      root.location.replace('/login/?next=' + next + '&role=' + encodeURIComponent(allow[0] || ''));
      return false;
    }
    return true;
  };

  api.registerServiceWorker = function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  };

  root.LavKareAPI = api;
})(typeof window !== 'undefined' ? window : globalThis);
