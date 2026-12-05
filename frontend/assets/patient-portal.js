/**
 * LavKare Patient Portal — live Cloud Run / Postgres (no booking localStorage).
 */
(function () {
  'use strict';

  if (!window.LavKareAPI || !LavKareAPI.requireRole('patient')) return;

  const $ = (s, r) => (r || document).querySelector(s);
  const api = LavKareAPI;

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function todayISO() { return new Date().toISOString().slice(0, 10); }
  function fmtTime(t) {
    if (!t) return '';
    const [h, m] = String(t).split(':').map(Number);
    const ap = h >= 12 ? 'PM' : 'AM';
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${ap}`;
  }
  function statusPill(a) {
    const map = {
      pending_payment: ['warn', 'Pay fee'],
      under_verification: ['warn', 'Under verification'],
      confirmed: ['ok', 'Confirmed'],
      checked_in: ['ok', 'Checked in'],
      in_consult: ['ok', 'In consult'],
      completed: ['', 'Completed'],
      rejected_refund_due: ['bad', 'Refund due'],
      rejected_unpaid: ['bad', 'Payment rejected'],
      cancelled: ['bad', 'Cancelled'],
    };
    const [cls, label] = map[a.status] || ['', a.status];
    return `<span class="pt-pill ${cls}">${esc(label)}</span>`;
  }
  function payPill(a) {
    const map = {
      unpaid: ['warn', 'Unpaid'],
      under_verification: ['warn', 'Verifying'],
      verified: ['ok', 'Paid'],
      verified_refund_due: ['warn', 'Refund owed'],
      rejected_unpaid: ['bad', 'Not received'],
    };
    const [cls, label] = map[a.paymentStatus] || ['', a.paymentStatus];
    return `<span class="pt-pill ${cls}">${esc(label)} · ₹${esc(a.feeAmount || 0)}</span>`;
  }
  function qrUrl(data, doctorQr) {
    // Prefer doctor-uploaded QR (stays on-platform). Fallback: UPI intent deep-link poster, not a third-party QR host.
    if (doctorQr) return doctorQr;
    // Encode a simple SVG placeholder pointing users to copy UPI / open intent — avoids leaking UPI strings to qrserver.com
    const label = encodeURIComponent(String(data || 'UPI').slice(0, 48));
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
        <rect width="200" height="200" fill="#F1F5F7"/>
        <rect x="16" y="16" width="168" height="168" rx="12" fill="#fff" stroke="#0B6E79" stroke-width="2"/>
        <text x="100" y="88" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" fill="#0F172A">Scan via your UPI app</text>
        <text x="100" y="112" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" fill="#0B6E79">${label.replace(/[<>&]/g, '')}</text>
        <text x="100" y="140" text-anchor="middle" font-family="system-ui,sans-serif" font-size="10" fill="#64748B">or tap Pay with UPI below</text>
      </svg>`
    );
  }
  function canCheckIn(a) {
    if (a.paymentStatus !== 'verified' || !['confirmed', 'checked_in'].includes(a.status)) return false;
    if (String(a.mode || '').toLowerCase().includes('clinic')) return true;
    const slot = new Date(`${a.date}T${a.time}:00`);
    return Date.now() >= slot.getTime() - 15 * 60 * 1000;
  }

  const S = {
    user: api.getUser(),
    tab: 'home',
    doctors: [],
    appointments: [],
    book: {
      doctorId: '',
      date: todayISO(),
      time: '10:30',
      mode: 'Online Video',
      chiefComplaint: '',
      age: '',
      gender: 'F',
      teleConsent: false,
      honestyConsent: false,
    },
    pay: null, // { appointmentId, payment payload }
    triage: { input: '', result: null, loading: false },
    loading: true,
    error: '',
  };

  let toastT;
  function toast(msg) {
    const el = $('#ptToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('show'), 2600);
  }

  async function refresh() {
    S.loading = true;
    render();
    try {
      const me = await api.me();
      S.user = me.user;
      api.setSession(api.getToken(), me.user);
      const [docs, appts] = await Promise.all([
        api.listDoctors(),
        api.listAppointments(),
      ]);
      S.doctors = docs.doctors || [];
      S.appointments = appts.appointments || [];
      if (!S.book.doctorId && S.doctors[0]) S.book.doctorId = S.doctors[0].id;
      S.error = '';
    } catch (e) {
      S.error = e.message || 'Could not load data';
      if (e.status === 401) {
        api.clearSession();
        location.replace('/login/?role=patient');
        return;
      }
    } finally {
      S.loading = false;
      render();
    }
  }

  function selectedDoctor() {
    return S.doctors.find((d) => d.id === S.book.doctorId) || null;
  }

  function renderHome() {
    const upcoming = S.appointments
      .filter((a) => !['completed', 'cancelled', 'rejected_refund_due'].includes(a.status))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const next = upcoming[0];
    return `
      <h1 class="pt-h1">Your care</h1>
      <p class="pt-sub">Book verified doctors, pay via UPI, and join online OPD when your Meet link is released.</p>
      ${S.error ? `<div class="pt-alert">${esc(S.error)}</div>` : ''}
      ${next ? renderApptCard(next, true) : `<div class="pt-card pt-empty">No active appointments. Book a doctor below.</div>`}
      <div class="pt-card">
        <h2>Quick triage</h2>
        <p class="pt-fine">Describe symptoms in English or Hinglish. This is not a diagnosis.</p>
        <div class="pt-field"><textarea id="triageIn" placeholder="e.g. 2 din se bukhar aur khansi">${esc(S.triage.input)}</textarea></div>
        <button class="pt-btn secondary" data-act="triage" ${S.triage.loading ? 'disabled' : ''}>${S.triage.loading ? 'Checking…' : 'Get doctor brief'}</button>
        ${S.triage.result ? renderTriage(S.triage.result) : ''}
      </div>
      <div class="pt-row" style="margin-top:8px">
        <button class="pt-btn" data-act="tab" data-v="book">Book appointment</button>
      </div>`;
  }

  function renderTriage(r) {
    return `<div class="pt-ai-box">
      ${r.emergency_red_flag ? `<div class="pt-alert">⚠ ${esc(r.warning || 'Emergency red flag — seek ER care')}</div>` : ''}
      <strong>Doctor brief</strong>
      <ul>${(r.brief || []).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
    </div>`;
  }

  function renderApptCard(a, highlight) {
    const delay = a.delayMinutes > 0
      ? `<div class="pt-alert warn">Clinic delay +${esc(a.delayMinutes)} min${a.delayNote ? ' — ' + esc(a.delayNote) : ''}</div>`
      : '';
    const meet = a.meetAvailable && a.meetLink
      ? `<a class="pt-btn sm" href="${esc(a.meetLink)}" target="_blank" rel="noopener">Join Google Meet</a>`
      : (a.paymentStatus === 'verified' && String(a.mode).includes('Online')
        ? `<span class="pt-fine">Meet link will appear when front desk shares it (~5 min before).</span>`
        : '');
    const payActions = ['pending_payment', 'rejected_unpaid'].includes(a.status) || a.paymentStatus === 'unpaid' || a.paymentStatus === 'rejected_unpaid'
      ? `<button class="pt-btn sm" data-act="open-pay" data-id="${esc(a.id)}">Pay / submit UTR</button>`
      : '';
    const checkIn = canCheckIn(a) && a.status === 'confirmed'
      ? `<button class="pt-btn sm secondary" data-act="checkin" data-id="${esc(a.id)}">Check in</button>`
      : (a.status === 'checked_in' ? `<span class="pt-pill ok">In waiting room</span>` : '');

    return `<div class="pt-card" ${highlight ? 'style="border-color:rgba(11,110,121,.35)"' : ''}>
      <div class="pt-between">
        <div>
          <strong style="font-size:17px">${esc(a.patientName)}</strong>
          <div class="pt-fine">${esc(a.date)} · ${esc(fmtTime(a.time))} · ${esc(a.mode)}</div>
          <div class="pt-fine">${esc(a.chiefComplaint || '')}</div>
          <div class="pt-fine">Ref ${esc(a.bookingRef || a.id)}</div>
        </div>
        <div style="text-align:right;display:grid;gap:6px;justify-items:end">
          ${statusPill(a)}${payPill(a)}
        </div>
      </div>
      ${delay}
      ${a.rejectionReason ? `<div class="pt-alert">${esc(a.rejectionReason)}</div>` : ''}
      <div class="pt-row" style="margin-top:12px">${payActions}${checkIn}${meet}</div>
    </div>`;
  }

  function renderBook() {
    const d = selectedDoctor();
    const fee = d
      ? (S.book.mode === 'In-Clinic' ? d.inClinicFee : d.onlineFee)
      : '—';
    return `
      <h1 class="pt-h1">Book OPD</h1>
      <p class="pt-sub">Verified doctors only. Registration number is shown before you confirm.</p>
      <div class="pt-card">
        <h2>Choose doctor</h2>
        <div class="pt-stack" style="display:grid;gap:8px">
          ${S.doctors.map((doc) => `
            <button type="button" class="pt-doc" data-act="pick-doc" data-id="${esc(doc.id)}" aria-pressed="${S.book.doctorId === doc.id}">
              <strong>${esc(doc.name)}</strong>
              <span class="pt-fine">${esc(doc.qualification || '')} · ${esc(doc.specialization || '')}</span>
              <span class="pt-pill ok">Reg ${esc(doc.registrationNumber || '—')} · ${esc(doc.registrationCouncil || '')}</span>
              <span class="pt-fine">Online ₹${esc(doc.onlineFee)} · Clinic ₹${esc(doc.inClinicFee)}</span>
            </button>`).join('') || '<div class="pt-empty">No verified doctors yet.</div>'}
        </div>
      </div>
      <div class="pt-card">
        <div class="pt-field"><label>Mode</label>
          <select id="bkMode">
            <option value="Online Video" ${S.book.mode === 'Online Video' ? 'selected' : ''}>Online video</option>
            <option value="In-Clinic" ${S.book.mode === 'In-Clinic' ? 'selected' : ''}>In-clinic</option>
          </select>
        </div>
        <div class="pt-row">
          <div class="pt-field" style="flex:1"><label>Date</label><input type="date" id="bkDate" value="${esc(S.book.date)}"></div>
          <div class="pt-field" style="flex:1"><label>Time</label><input type="time" id="bkTime" value="${esc(S.book.time)}"></div>
        </div>
        <div class="pt-row">
          <div class="pt-field" style="flex:1"><label>Age</label><input id="bkAge" type="number" min="1" value="${esc(S.book.age)}"></div>
          <div class="pt-field" style="flex:1"><label>Gender</label>
            <select id="bkGender">
              ${['F', 'M', 'Other'].map((g) => `<option ${S.book.gender === g ? 'selected' : ''}>${g}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="pt-field"><label>Chief complaint</label>
          <textarea id="bkCc" placeholder="Briefly describe your symptoms">${esc(S.book.chiefComplaint)}</textarea>
        </div>
        <div class="pt-fine" style="margin-bottom:10px">Fee for this visit: <strong>₹${esc(fee)}</strong>
          ${d ? ` · Reg <strong>${esc(d.registrationNumber || '—')}</strong> (${esc(d.registrationCouncil || '')})` : ''}
        </div>
        <label class="pt-check" style="margin-top:10px">
          <input type="checkbox" id="bkTeleConsent" ${S.book.teleConsent ? 'checked' : ''}>
          <span>I consent to teleconsultation / OPD under India’s Telemedicine Practice Guidelines and DPDP Act with ${esc(d?.name || 'the doctor')}. I understand this is not for emergencies (call 112/108). I accept the <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>, <a href="/terms" target="_blank" rel="noopener">Terms</a>, and <a href="/disclaimer" target="_blank" rel="noopener">Disclaimer</a>.</span>
        </label>
        <label class="pt-check" style="margin-top:10px">
          <input type="checkbox" id="bkHonestyConsent" ${S.book.honestyConsent ? 'checked' : ''}>
          <span><strong>Payment Honesty Declaration:</strong> I will submit only a genuine UTR for my payment to this doctor. I understand that fake, forged, reused, or altered UTRs / screenshots may constitute cheating/forgery under BNS 2023 &amp; the IT Act 2000 and can lead to account ban and legal reporting.</span>
        </label>
        <button class="pt-btn" style="margin-top:14px" data-act="confirm-book" ${!(S.book.teleConsent && S.book.honestyConsent && d) ? 'disabled' : ''}>Confirm &amp; pay via UPI</button>
      </div>`;
  }

  function renderPay() {
    const p = S.pay;
    if (!p) return `<div class="pt-empty">Nothing to pay.</div>`;
    const intent = p.upiIntent || '';
    const qr = p.upiQrUrl || (intent ? qrUrl(p.upiId || intent, p.upiQrUrl) : '');
    return `
      <h1 class="pt-h1">UPI payment</h1>
      <p class="pt-sub">Pay ₹${esc(p.amount)} to ${esc(p.payeeName)} · Ref <strong>${esc(p.bookingRef)}</strong></p>
      <div class="pt-card">
        <div class="pt-fine">Doctor reg: ${esc(p.doctorRegistration || '—')} · ${esc(p.doctorCouncil || '')}</div>
        <div class="pt-row" style="margin:14px 0;justify-content:center">${qr ? `<img class="pt-qr" src="${esc(qr)}" alt="UPI QR">` : ''}</div>
        <div class="pt-field"><label>UPI ID</label>
          <div class="pt-row">
            <input readonly value="${esc(p.upiId || '')}" id="upiIdVal" style="flex:1">
            <button class="pt-btn sm secondary" data-act="copy-upi" type="button">Copy</button>
          </div>
        </div>
        <a class="pt-btn" href="${esc(intent)}" data-act="open-upi">Open UPI app (GPay / PhonePe / Paytm / BHIM)</a>
        <p class="pt-fine" style="margin-top:10px">After paying, enter the UTR / UPI transaction ID below. Screenshot is optional.</p>
      </div>
      <div class="pt-card">
        <div class="pt-field"><label>UTR / Transaction ID *</label><input id="payUtr" placeholder="12-digit UTR" required></div>
        <div class="pt-field"><label>Payment screenshot (optional)</label><input id="payShot" type="file" accept="image/*"></div>
        <div class="pt-field"><label>Refund UPI ID (optional)</label><input id="payRefund" placeholder="yourupi@bank"></div>
        <button class="pt-btn" data-act="submit-utr">Submit for verification</button>
        <button class="pt-btn ghost" data-act="tab" data-v="visits">Back to visits</button>
      </div>`;
  }

  function renderVisits() {
    const list = [...S.appointments].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    return `
      <h1 class="pt-h1">Visits</h1>
      <p class="pt-sub">Live status from the clinic — payment, delays, and Meet release.</p>
      ${list.map((a) => renderApptCard(a, false)).join('') || '<div class="pt-card pt-empty">No visits yet.</div>'}`;
  }

  function footer() {
    const legal = window.LavKareLegal
      ? LavKareLegal.footerHTML('pt-foot')
      : `<footer class="pt-foot">LavKare · Udyam UDYAM-UP-29-0271619</footer>`;
    return `${legal}
      <div style="text-align:center;margin-top:8px">
        <button class="pt-btn ghost" data-act="enable-push">Enable notifications</button>
        <button class="pt-btn ghost" data-act="logout">Sign out</button>
      </div>`;
  }

  function render() {
    const root = $('#ptApp');
    if (!root) return;
    const body = S.loading && !S.appointments.length
      ? `<div class="pt-card pt-empty">Loading your clinic…</div>`
      : S.tab === 'book' ? renderBook()
        : S.tab === 'pay' ? renderPay()
          : S.tab === 'visits' ? renderVisits()
            : renderHome();

    root.innerHTML = `
      <div class="pt-shell">
        <div class="pt-top">
          <img src="/assets/lavkare-logo.svg" alt="LavKare">
          <div class="who">${esc(S.user?.name || 'Patient')}<br><span class="pt-fine">@${esc(S.user?.username || 'patient')}</span></div>
        </div>
        ${body}
        ${footer()}
      </div>
      <nav class="pt-nav" aria-label="Patient">
        <button data-act="tab" data-v="home" ${S.tab === 'home' ? 'aria-current="page"' : ''}>Home</button>
        <button data-act="tab" data-v="book" ${S.tab === 'book' || S.tab === 'pay' ? 'aria-current="page"' : ''}>Book</button>
        <button data-act="tab" data-v="visits" ${S.tab === 'visits' ? 'aria-current="page"' : ''}>Visits</button>
      </nav>
      <div id="ptToast" class="pt-toast" role="status"></div>`;
  }

  async function fileToDataUrl(file) {
    if (!file) return '';
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  async function onAct(act, el, e) {
    if (act === 'tab') {
      S.tab = el.getAttribute('data-v') || 'home';
      render();
      return;
    }
    if (act === 'logout') {
      api.logout();
      location.href = '/login/?role=patient';
      return;
    }
    if (act === 'pick-doc') {
      S.book.doctorId = el.getAttribute('data-id');
      render();
      return;
    }
    if (act === 'triage') {
      S.triage.input = $('#triageIn')?.value || '';
      S.triage.loading = true;
      render();
      try {
        S.triage.result = await api.clinicalAi({ mode: 'triage', complaint: S.triage.input });
      } catch (err) {
        toast(err.message || 'Triage failed');
      }
      S.triage.loading = false;
      render();
      return;
    }
    if (act === 'enable-push') {
      const r = await api.enablePush();
      toast(r.ok ? 'Notifications enabled' : ('Push: ' + (r.reason || 'unavailable')));
      return;
    }
    if (act === 'confirm-book') {
      S.book.mode = $('#bkMode')?.value || S.book.mode;
      S.book.date = $('#bkDate')?.value || S.book.date;
      S.book.time = $('#bkTime')?.value || S.book.time;
      S.book.age = $('#bkAge')?.value || '';
      S.book.gender = $('#bkGender')?.value || 'F';
      S.book.chiefComplaint = $('#bkCc')?.value || '';
      S.book.teleConsent = !!$('#bkTeleConsent')?.checked;
      S.book.honestyConsent = !!$('#bkHonestyConsent')?.checked;
      if (!S.book.teleConsent || !S.book.honestyConsent) {
        return toast('Both consent checkboxes are required');
      }
      try {
        const result = await api.bookAppointment({
          doctorUserId: S.book.doctorId,
          date: S.book.date,
          time: S.book.time,
          mode: S.book.mode,
          chiefComplaint: S.book.chiefComplaint,
          age: Number(S.book.age) || null,
          gender: S.book.gender,
          patientName: S.user.name,
          consentAccepted: true,
          telemedicineConsent: true,
          paymentHonestyConsent: true,
          policyVersion: (window.LavKareLegal && LavKareLegal.ENTITY.policyVersion) || '2026-04-01',
        });
        S.pay = Object.assign({ appointmentId: result.appointment.id }, result.payment);
        S.tab = 'pay';
        toast('Booking created — complete UPI payment');
        await refresh();
        S.tab = 'pay';
        render();
      } catch (err) {
        toast(err.message || 'Booking failed');
      }
      return;
    }
    if (act === 'open-pay') {
      const id = el.getAttribute('data-id');
      try {
        const upi = await api.getUpi(id);
        S.pay = Object.assign({ appointmentId: id }, upi);
        S.tab = 'pay';
        render();
      } catch (err) {
        toast(err.message || 'Could not load UPI');
      }
      return;
    }
    if (act === 'copy-upi') {
      const v = S.pay?.upiId || '';
      try { await navigator.clipboard.writeText(v); toast('UPI ID copied'); } catch (_) { toast(v); }
      return;
    }
    if (act === 'open-upi') {
      // let default anchor work; also toast
      toast('Opening UPI app…');
      return;
    }
    if (act === 'submit-utr') {
      const utr = $('#payUtr')?.value?.trim() || '';
      if (utr.length < 6) return toast('Enter a valid UTR');
      const shot = $('#payShot')?.files?.[0];
      let paymentScreenshotUrl = '';
      try {
        if (shot) paymentScreenshotUrl = await fileToDataUrl(shot);
      } catch (_) {}
      try {
        await api.submitPayment(S.pay.appointmentId, {
          utrNumber: utr,
          paymentScreenshotUrl,
          patientRefundUpi: $('#payRefund')?.value?.trim() || '',
        });
        toast('Submitted — under verification');
        S.tab = 'visits';
        await refresh();
      } catch (err) {
        toast(err.message || 'Submit failed');
      }
      return;
    }
    if (act === 'checkin') {
      try {
        await api.checkIn(el.getAttribute('data-id'));
        toast('Checked in');
        await refresh();
      } catch (err) {
        toast(err.message || 'Check-in not available yet');
      }
    }
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.getAttribute('data-act');
    if (act === 'open-upi') return; // allow navigation
    e.preventDefault();
    onAct(act, el, e);
  });

  // Keep book form fields in sync when typing without full re-render loss on tab
  document.addEventListener('change', (e) => {
    if (e.target.id === 'bkTeleConsent') {
      S.book.teleConsent = e.target.checked;
      const btn = document.querySelector('[data-act="confirm-book"]');
      if (btn) btn.disabled = !(S.book.teleConsent && S.book.honestyConsent && selectedDoctor());
    }
    if (e.target.id === 'bkHonestyConsent') {
      S.book.honestyConsent = e.target.checked;
      const btn = document.querySelector('[data-act="confirm-book"]');
      if (btn) btn.disabled = !(S.book.teleConsent && S.book.honestyConsent && selectedDoctor());
    }
    if (e.target.id === 'bkMode') S.book.mode = e.target.value;
  });

  setInterval(() => {
    if (document.visibilityState === 'visible') {
      api.listAppointments().then((r) => {
        S.appointments = r.appointments || [];
        if (S.tab === 'home' || S.tab === 'visits') render();
      }).catch(() => undefined);
    }
  }, 12000);

  api.registerServiceWorker();
  refresh();
})();
