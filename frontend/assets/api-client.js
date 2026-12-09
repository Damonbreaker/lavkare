/**
 * LavKare API client — Cloudflare Pages → Cloud Run (Postgres)
 * Auth session stays in localStorage; clinical/booking state lives on the API.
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
    login(emailOrId, password) {
      return this.request('/api/auth/login', {
        method: 'POST',
        body: { email: emailOrId, identifier: emailOrId, password },
      }).then((data) => {
        this.setSession(data.token, data.user);
        return data;
      });
    },
    joinAppointment(token) {
      return this.request('/api/appointments/join/' + encodeURIComponent(token));
    },
    register(body) {
      return this.request('/api/auth/register', { method: 'POST', body }).then((data) => {
        this.setSession(data.token, data.user);
        return data;
      });
    },
    checkUsername(username) {
      return this.request('/api/auth/check-username?username=' + encodeURIComponent(username || ''));
    },
    getPublicConfig() {
      return this.request('/api/config/public');
    },
    getAuthConfig() {
      return this.request('/api/auth/config');
    },
    googleSignIn(body) {
      return this.request('/api/auth/google', { method: 'POST', body: body || {} }).then((data) => {
        if (data && data.token) this.setSession(data.token, data.user);
        return data;
      });
    },
    sendWhatsAppOtp(phone) {
      return this.request('/api/auth/send-whatsapp-otp', { method: 'POST', body: { phone } });
    },
    verifyWhatsAppOtp(phone, otp) {
      return this.request('/api/auth/verify-whatsapp-otp', { method: 'POST', body: { phone, otp } });
    },
    verifyDoctorRegistration(doctorId) {
      return this.request('/api/doctors/verify-registration', {
        method: 'POST',
        body: doctorId ? { doctorId } : {},
      });
    },
    abdmHealth() { return this.request('/api/abdm/health'); },
    abdmStatus() { return this.request('/api/abdm/status'); },
    verifyAbdmHpr(hprId) {
      return this.request('/api/abdm/doctor/verify-hpr', { method: 'POST', body: { hprId } });
    },
    linkAbha(abha) {
      return this.request('/api/abdm/patient/link-abha', { method: 'POST', body: { abha } });
    },
    logout() {
      this.clearSession();
    },
    me() { return this.request('/api/auth/me'); },
    updateMe(patch) { return this.request('/api/auth/me', { method: 'PATCH', body: patch }); },
    recordConsent(body) { return this.request('/api/auth/consent', { method: 'POST', body }); },

    listDoctors(all) {
      return this.request('/api/doctors' + (all ? '?all=1' : ''));
    },
    listPendingDoctors() { return this.request('/api/doctors/pending'); },
    listApprovedDoctors() { return this.request('/api/doctors/approved'); },
    getDoctor(id) { return this.request('/api/doctors/' + encodeURIComponent(id)); },
    getDoctorWelcomeKit(id) {
      return this.request('/api/doctors/' + encodeURIComponent(id) + '/welcome-kit');
    },
    updateDoctorWelcomeKit(id, body) {
      return this.request('/api/doctors/' + encodeURIComponent(id) + '/welcome-kit', {
        method: 'PATCH',
        body,
      });
    },
    getPublicDoctorByUsername(username) {
      return this.request('/api/doctors/public/by-username/' + encodeURIComponent(username));
    },
    googlePlacesStatus() {
      return this.request('/api/doctors/google-places/status');
    },
    googleClinicSearch(q) {
      return this.request('/api/doctors/google-search?q=' + encodeURIComponent(q || ''));
    },
    googleClinicPlace(placeId) {
      return this.request('/api/doctors/google-place/' + encodeURIComponent(placeId || ''));
    },
    extractLetterhead(imageDataUrl) {
      return this.request('/api/doctors/extract-letterhead', {
        method: 'POST',
        body: { imageDataUrl },
      });
    },
    getWelcomeKitByToken(token) {
      return this.request('/api/doctors/welcome-kit/' + encodeURIComponent(token));
    },
    linkCoordinator(username) {
      return this.request('/api/doctors/me/coordinators', { method: 'POST', body: { username } });
    },
    listMyCoordinators() { return this.request('/api/doctors/me/coordinators'); },
    setSelfCoordinator(enabled) {
      return this.request('/api/doctors/me/self-coordinator', { method: 'POST', body: { enabled: !!enabled } });
    },
    listLinkedDoctors() { return this.request('/api/doctors/linked/mine'); },
    verifyDoctor(id, status, reason) {
      return this.request('/api/doctors/' + encodeURIComponent(id) + '/verify', {
        method: 'PATCH',
        body: { status, reason: reason || undefined, approval_status: status },
      });
    },

    getClinicState() { return this.request('/api/clinic/state'); },
    putClinicState(payload) { return this.request('/api/clinic/state', { method: 'PUT', body: payload }); },

    listAppointments(qs) {
      const q = qs && qs.doctorId ? ('?doctorId=' + encodeURIComponent(qs.doctorId)) : '';
      return this.request('/api/appointments' + q);
    },
    getAppointment(id) { return this.request('/api/appointments/' + encodeURIComponent(id)); },
    bookAppointment(body) {
      return this.request('/api/appointments/book', { method: 'POST', body });
    },
    submitPayment(id, body) {
      return this.request('/api/appointments/' + encodeURIComponent(id) + '/payment', { method: 'POST', body });
    },
    createCashfreeOrder(appointmentId) {
      return this.request('/api/payments/cashfree/create-order', {
        method: 'POST',
        body: { appointmentId },
      });
    },
    verifyCashfreeOrder(orderId) {
      return this.request('/api/payments/cashfree/verify/' + encodeURIComponent(orderId));
    },
    listCoordinatorPayouts() {
      return this.request('/api/coordinator/payouts');
    },
    settleCoordinatorPayouts(payoutIds, payoutUtr) {
      return this.request('/api/coordinator/payouts/settle', {
        method: 'POST',
        body: { payout_ids: payoutIds, payout_utr: payoutUtr },
      });
    },
    doctorEarnings() {
      return this.request('/api/doctors/me/earnings');
    },
    requestReschedule(id, preferredDate, preferredTime) {
      return this.request('/api/appointments/' + encodeURIComponent(id) + '/reschedule-request', {
        method: 'POST',
        body: { preferredDate, preferredTime },
      });
    },
    decideReschedule(id, decision) {
      return this.request('/api/appointments/' + encodeURIComponent(id) + '/reschedule-decision', {
        method: 'POST',
        body: { decision },
      });
    },
    getPrescription(apptId) {
      return this.request('/api/clinic/prescriptions/' + encodeURIComponent(apptId));
    },
    publicConfig() {
      return this.request('/api/config/public');
    },
    getUpi(id) {
      return this.request('/api/appointments/' + encodeURIComponent(id) + '/upi');
    },
    paymentDecision(id, decision, extra) {
      return this.request('/api/appointments/' + encodeURIComponent(id) + '/payment-decision', {
        method: 'POST', body: Object.assign({ decision }, extra || {}),
      });
    },
    checkIn(id) {
      return this.request('/api/appointments/' + encodeURIComponent(id) + '/check-in', { method: 'POST', body: {} });
    },
    setDelay(id, minutes, note) {
      return this.request('/api/appointments/' + encodeURIComponent(id) + '/delay', {
        method: 'POST', body: { minutes, note },
      });
    },
    releaseMeet(id, meetLink) {
      return this.request('/api/appointments/' + encodeURIComponent(id) + '/release-meet', {
        method: 'POST', body: meetLink ? { meetLink } : {},
      });
    },
    upsertAppointment(a) { return this.request('/api/appointments', { method: 'POST', body: a }); },
    patchAppointment(id, patch) {
      return this.request('/api/appointments/' + encodeURIComponent(id), { method: 'PATCH', body: patch });
    },

    listBookingRequests() { return this.request('/api/clinic/booking-requests'); },
    upsertBookingRequest(r) { return this.request('/api/clinic/booking-requests', { method: 'POST', body: r }); },
    patchBookingRequest(id, patch) {
      return this.request('/api/clinic/booking-requests/' + encodeURIComponent(id), { method: 'PATCH', body: patch });
    },
    savePrescription(rx) { return this.request('/api/clinic/prescriptions', { method: 'POST', body: rx }); },
    clinicalAi(body) { return this.request('/api/clinical-ai', { method: 'POST', body }); },
    searchMedicines(q) {
      return this.request('/api/medicines/search?q=' + encodeURIComponent(q || ''));
    },
    listMyMedicines() { return this.request('/api/medicines/mine'); },
    saveMyMedicine(body) {
      return this.request('/api/medicines/mine', { method: 'POST', body });
    },
    deleteMyMedicine(id) {
      return this.request('/api/medicines/mine/' + encodeURIComponent(id), { method: 'DELETE' });
    },
    useMyMedicine(id) {
      return this.request('/api/medicines/mine/' + encodeURIComponent(id) + '/use', { method: 'POST', body: {} });
    },
    parseRxShorthand(body) {
      return this.request('/api/medicines/parse-shorthand', { method: 'POST', body });
    },
    checkScheduleX(text) {
      return this.request('/api/medicines/check-schedule-x', { method: 'POST', body: { text } });
    },
    smartInstructions(body) {
      return this.request('/api/medicines/smart-instructions', { method: 'POST', body })
        .catch(() => this.request('/api/clinical-ai', { method: 'POST', body: Object.assign({ mode: 'smart_instructions' }, body || {}) }));
    },
    getVapidPublicKey() { return this.request('/api/push/vapid-public-key'); },
    pushSubscribe(subscription) {
      return this.request('/api/push/subscribe', {
        method: 'POST',
        body: { subscription: subscription.toJSON ? subscription.toJSON() : subscription },
      });
    },
  };

  api.requireRole = function requireRole(roles) {
    const allow = Array.isArray(roles) ? roles : [roles];
    const user = this.getUser();
    const token = this.getToken();
    if (!token || !user || !allow.includes(user.role)) {
      const next = encodeURIComponent((root.location.pathname || '/') + (root.location.search || ''));
      root.location.replace('/login/?next=' + next + '&role=' + encodeURIComponent(allow[0] || ''));
      return false;
    }
    return true;
  };

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  api.registerServiceWorker = function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return Promise.resolve(null);
    return navigator.serviceWorker.register('/sw.js').catch(() => null);
  };

  /** Request notification permission + subscribe with VAPID (best-effort). */
  api.enablePush = async function enablePush() {
    try {
      if (!('Notification' in root) || !('serviceWorker' in navigator) || !('PushManager' in root)) {
        return { ok: false, reason: 'unsupported' };
      }
      await this.registerServiceWorker();
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return { ok: false, reason: 'denied' };
      const { publicKey, enabled } = await this.getVapidPublicKey();
      if (!enabled || !publicKey) return { ok: false, reason: 'server_disabled' };
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }
      await this.pushSubscribe(sub);
      return { ok: true };
    } catch (err) {
      return { ok: false, reason: err.message || 'failed' };
    }
  };

  root.LavKareAPI = api;
})(typeof window !== 'undefined' ? window : globalThis);
