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
  function hoursUntilAppt(a) {
    const start = new Date(`${a.date}T${String(a.time || '00:00').slice(0, 5)}:00`);
    return (start.getTime() - Date.now()) / 3600000;
  }
  function canReschedule(a) {
    if (!['confirmed', 'checked_in', 'pending_payment'].includes(a.status) && a.paymentStatus !== 'verified') return false;
    if (['completed', 'cancelled', 'rejected_unpaid', 'rejected_refund_due'].includes(a.status)) return false;
    if (a.rescheduleStatus === 'pending') return false;
    return hoursUntilAppt(a) >= 2;
  }
  function mapsBlock(address, mapsUrl, lat, lng) {
    if (!address && !mapsUrl && !(lat && lng)) return '';
    const q = mapsUrl || (lat && lng ? `${lat},${lng}` : address);
    const directions = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
    let embed = '';
    if (S.mapsKey && (address || (lat && lng))) {
      const embedQ = (lat && lng) ? `${lat},${lng}` : address;
      embed = `<iframe title="Clinic map" loading="lazy" referrerpolicy="no-referrer-when-downgrade"
        style="width:100%;height:180px;border:0;border-radius:12px;margin:10px 0"
        src="https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(S.mapsKey)}&q=${encodeURIComponent(embedQ)}"></iframe>`;
    } else if (address || mapsUrl) {
      embed = `<iframe title="Clinic map" loading="lazy" style="width:100%;height:180px;border:0;border-radius:12px;margin:10px 0"
        src="https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=15&output=embed"></iframe>`;
    }
    return `<div class="pt-fine" style="margin-top:8px"><strong>Clinic</strong><br>${esc(address || '—')}</div>
      ${embed}
      <a class="pt-btn sm secondary" href="${esc(directions)}" target="_blank" rel="noopener">View on Google Maps / Get Directions</a>`;
  }
  function prescriptionBlock(a) {
    const rx = a.prescription;
    if (!rx) return `<div class="pt-fine" style="margin-top:8px">No prescription / clinical notes yet.</div>`;
    const meds = Array.isArray(rx.meds) ? rx.meds : [];
    return `<details style="margin-top:10px" open>
      <summary class="pt-fine"><strong>Doctor's Prescription</strong></summary>
      <div class="pt-ai-box" style="margin-top:8px">
        <div class="pt-fine" style="margin-bottom:6px"><strong>${esc(a.doctorName || 'Doctor')}</strong>
          ${a.doctorQualification || a.doctorSpecialization ? ` · ${esc([a.doctorQualification, a.doctorSpecialization].filter(Boolean).join(' · '))}` : ''}
        </div>
        ${rx.diagnosis ? `<div><strong>Diagnosis:</strong> ${esc(rx.diagnosis)}</div>` : ''}
        ${meds.length ? `<div style="margin-top:8px"><strong>Medicines</strong><ol style="margin:6px 0 0;padding-left:18px">${meds.map((m) => {
          if (typeof m === 'string') return `<li>${esc(m)}</li>`;
          const line = [m.name, m.strength, m.form].filter(Boolean).join(' ');
          const dose = m.human || [m.freq, m.meal, m.dur || m.duration].filter(Boolean).join(' · ');
          return `<li style="margin-bottom:6px"><strong>${esc(line)}</strong><div class="pt-fine">${esc(dose)}</div>${m.instructions ? `<div class="pt-fine">${esc(m.instructions)}</div>` : ''}</li>`;
        }).join('')}</ol></div>` : ''}
        ${rx.advice || rx.specialAdvice ? `<div style="margin-top:6px"><strong>Advice:</strong> ${esc(rx.advice || rx.specialAdvice)}</div>` : ''}
        ${rx.notes ? `<div style="margin-top:6px"><strong>Notes:</strong> ${esc(rx.notes)}</div>` : ''}
        ${rx.followUp ? `<div class="pt-fine" style="margin-top:6px">Follow-up: ${esc(rx.followUp)}</div>` : ''}
        <p class="pt-fine" style="margin-top:10px">Facilitated by LavKare · Prescribed independently by the doctor</p>
        <button class="pt-btn sm secondary" style="margin-top:8px" data-act="print-rx" data-id="${esc(a.id)}">Print / Save PDF</button>
      </div>
    </details>`;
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
    payBusy: false,
    bookBusy: false,
    mapsKey: '',
    abdmSandbox: true,
    abdmConfigured: false,
    abhaInput: '',
    abhaBusy: false,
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
      const [docs, appts, cfg] = await Promise.all([
        api.listDoctors(),
        api.listAppointments(),
        api.publicConfig().catch(() => ({})),
      ]);
      S.doctors = docs.doctors || [];
      S.appointments = appts.appointments || [];
      S.mapsKey = cfg.googleMapsApiKey || '';
      S.abdmSandbox = cfg.abdmSandbox !== false;
      S.abdmConfigured = !!cfg.abdmConfigured;
      S.abhaInput = me.user?.abhaAddress || me.user?.abhaNumber || S.abhaInput || '';
      try {
        const qs = new URLSearchParams(location.search || '');
        const deepDoctor = qs.get('doctor') || '';
        const deepUser = qs.get('username') || '';
        if (deepDoctor && S.doctors.some((d) => d.id === deepDoctor)) S.book.doctorId = deepDoctor;
        else if (deepUser) {
          const match = S.doctors.find((d) => String(d.username || '').toLowerCase() === String(deepUser).toLowerCase());
          if (match) S.book.doctorId = match.id;
        }
      } catch (_) {}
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
      <p class="pt-sub">Book a doctor, pay securely, and join your consultation when it opens.</p>
      ${S.error ? `<div class="pt-alert">${esc(S.error)}</div>` : ''}
      ${next ? renderApptCard(next, true) : `<div class="pt-card pt-empty">No active appointments.</div>`}
      <div class="pt-card">
        <h2>Quick triage</h2>
        <p class="pt-fine">One-line symptom note for the doctor (not a diagnosis).</p>
        <div class="pt-field"><textarea id="triageIn" placeholder="e.g. fever and cough for 2 days">${esc(S.triage.input)}</textarea></div>
        <button class="pt-btn secondary" data-act="triage" ${S.triage.loading ? 'disabled' : ''}>${S.triage.loading ? 'Checking…' : 'Get doctor brief'}</button>
        ${S.triage.result ? renderTriage(S.triage.result) : ''}
      </div>
      ${S.abdmConfigured ? `<div class="pt-card" style="margin-top:12px">
        <h2>Link ABHA ${S.user?.role === 'coordinator' || location.search.includes('dev=1') ? (S.abdmSandbox ? '<span class="pt-pill warn">Sandbox</span>' : '') : ''}</h2>
        <p class="pt-fine">Optional Ayushman Bharat Health Account link.</p>
        ${S.user?.abhaVerified
          ? `<div class="pt-pill ok">ABHA linked${S.user.abhaAddress || S.user.abhaNumber ? ': ' + esc(S.user.abhaAddress || S.user.abhaNumber) : ''}</div>`
          : ''}
        <div class="pt-field" style="margin-top:8px">
          <input id="abhaIn" placeholder="14-digit ABHA or ABHA address" value="${esc(S.abhaInput || '')}">
        </div>
        <button class="pt-btn secondary" data-act="link-abha" ${S.abhaBusy ? 'disabled' : ''}>
          ${S.abhaBusy ? 'Linking…' : 'Link ABHA'}
        </button>
      </div>` : ''}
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
    const meet = a.joinPath && a.meetAvailable
      ? `<a class="pt-btn sm" href="${esc(a.joinPath)}">Join consultation</a>`
      : (a.paymentStatus === 'verified' && String(a.mode).includes('Online')
        ? `<span class="pt-fine">Join opens 15 minutes before your slot.</span>`
        : (a.joinPath && a.paymentStatus === 'verified'
          ? `<a class="pt-btn sm secondary" href="${esc(a.joinPath)}">Consultation link</a>`
          : ''));
    const payActions = ['pending_payment', 'rejected_unpaid'].includes(a.status) || a.paymentStatus === 'unpaid' || a.paymentStatus === 'rejected_unpaid'
      ? `<button class="pt-btn sm" data-act="open-pay" data-id="${esc(a.id)}">Pay Now</button>`
      : '';
    const checkIn = canCheckIn(a) && a.status === 'confirmed'
      ? `<button class="pt-btn sm secondary" data-act="checkin" data-id="${esc(a.id)}">Check in</button>`
      : (a.status === 'checked_in' ? `<span class="pt-pill ok">In waiting room</span>` : '');
    const resched = a.rescheduleStatus === 'pending'
      ? `<span class="pt-pill warn">Reschedule pending → ${esc(a.requestedDate || '')} ${esc(fmtTime(a.requestedTime || ''))}</span>`
      : (canReschedule(a)
        ? `<button class="pt-btn sm secondary" data-act="reschedule" data-id="${esc(a.id)}">Request reschedule</button>`
        : '');
    const inClinic = String(a.mode || '').toLowerCase().includes('clinic');
    const maps = inClinic ? mapsBlock(a.clinicAddress, a.clinicMapsUrl, a.clinicLat, a.clinicLng) : '';

    return `<div class="pt-card" ${highlight ? 'style="border-color:rgba(11,110,121,.35)"' : ''}>
      <div class="pt-between">
        <div>
          <strong style="font-size:17px">${esc(a.doctorName || 'Doctor')}</strong>
          <div class="pt-fine">${esc(a.doctorSpecialization || a.doctorQualification || '')}</div>
          <div class="pt-fine">${esc(a.date)} · ${esc(fmtTime(a.time))} · ${esc(a.mode)}</div>
          <div class="pt-fine">${esc(a.chiefComplaint || '')}</div>
          <div class="pt-fine">Patient ${esc(a.patientName || '')} · Ref ${esc(a.bookingRef || a.id)}</div>
        </div>
        <div style="text-align:right;display:grid;gap:6px;justify-items:end">
          ${statusPill(a)}${payPill(a)}
        </div>
      </div>
      ${delay}
      ${a.rejectionReason ? `<div class="pt-alert">${esc(a.rejectionReason)}</div>` : ''}
      ${maps}
      ${prescriptionBlock(a)}
      <div class="pt-row" style="margin-top:12px;flex-wrap:wrap">${payActions}${checkIn}${meet}${resched}</div>
    </div>`;
  }

  function renderBook() {
    const d = selectedDoctor();
    const fee = d
      ? (S.book.mode === 'In-Clinic' ? d.inClinicFee : d.onlineFee)
      : '—';
    return `
      <h1 class="pt-h1">Book OPD</h1>
      <p class="pt-sub">Choose a verified doctor and confirm your slot.</p>
      <div class="pt-card">
        <h2>Choose doctor</h2>
        <div class="pt-stack" style="display:grid;gap:8px">
          ${S.doctors.map((doc) => `
            <button type="button" class="pt-doc" data-act="pick-doc" data-id="${esc(doc.id)}" aria-pressed="${S.book.doctorId === doc.id}">
              <strong>${esc(doc.name)}</strong>
              <span class="pt-fine">${esc(doc.qualification || '')} · ${esc(doc.specialization || '')}</span>
              <span class="pt-pill ok">Reg ${esc(doc.registrationNumber || '—')} · ${esc(doc.registrationCouncil || '')}</span>
              <span class="pt-fine">Online ₹${esc(doc.onlineFee)} · Clinic ₹${esc(doc.inClinicFee)}</span>
              ${doc.clinicAddress ? `<span class="pt-fine">Clinic: ${esc(doc.clinicAddress)}</span>` : ''}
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
        ${S.book.mode === 'In-Clinic' && d ? mapsBlock(d.clinicAddress, d.clinicMapsUrl, d.clinicLat, d.clinicLng) : ''}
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
          <span>I consent to telemedicine/OPD with ${esc(d?.name || 'the doctor')} (not for emergencies — call 112/108). <a href="/telemedicine-disclaimer" target="_blank" rel="noopener">Disclaimer</a></span>
        </label>
        <label class="pt-check" style="margin-top:10px">
          <input type="checkbox" id="bkHonestyConsent" ${S.book.honestyConsent ? 'checked' : ''}>
          <span>I agree to pay via Cashfree and the <a href="/refund-policy" target="_blank" rel="noopener">Refund Policy</a>.</span>
        </label>
        <button class="pt-btn" style="margin-top:14px" data-act="confirm-book" ${!(S.book.teleConsent && S.book.honestyConsent && d) || S.bookBusy ? 'disabled' : ''}>${S.bookBusy ? 'Booking…' : 'Confirm &amp; Pay Now'}</button>
      </div>`;
  }

  function renderPay() {
    const p = S.pay;
    if (!p) return `<div class="pt-empty">Nothing to pay.</div>`;
    return `
      <h1 class="pt-h1">Pay consultation fee</h1>
      <p class="pt-sub">Cashfree checkout · ₹${esc(p.amount)} · Ref <strong>${esc(p.bookingRef)}</strong></p>
      <div class="pt-card">
        <div class="pt-fine">Doctor: ${esc(p.payeeName || '—')}</div>
        <div class="pt-fine">Reg ${esc(p.doctorRegistration || '—')} · ${esc(p.doctorCouncil || '')}</div>
        <div style="margin:18px 0;font-size:28px;font-weight:800;letter-spacing:-.02em;color:#0A5A63">₹${esc(p.amount)}</div>
        <p class="pt-fine">Pay with UPI, cards, or netbanking. Online join unlocks after payment.</p>
        <button class="pt-btn" style="margin-top:14px" data-act="pay-cashfree" ${S.payBusy ? 'disabled' : ''}>${S.payBusy ? 'Opening checkout…' : 'Pay Now'}</button>
        <button class="pt-btn ghost" data-act="tab" data-v="visits">Back to visits</button>
      </div>`;
  }

  function renderVisits() {
    const upcoming = S.appointments
      .filter((a) => !['completed', 'cancelled', 'rejected_refund_due', 'rejected_unpaid'].includes(a.status))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const all = [...S.appointments].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    return `
      <h1 class="pt-h1">Appointment History</h1>
      <p class="pt-sub">Upcoming, completed, rescheduled, and cancelled visits with prescriptions.</p>
      <h2 style="font-size:16px;margin:14px 0 8px">Upcoming</h2>
      ${upcoming.map((a) => renderApptCard(a, false)).join('') || '<div class="pt-card pt-empty">No upcoming appointments.</div>'}
      <h2 style="font-size:16px;margin:18px 0 8px">Full history</h2>
      ${all.map((a) => renderApptCard(a, false)).join('') || '<div class="pt-card pt-empty">No visits yet.</div>'}`;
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
          <img src="/assets/lavkare-logo.png" alt="LavKare">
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
    if (act === 'link-abha') {
      S.abhaInput = $('#abhaIn')?.value || S.abhaInput || '';
      if (!S.abhaInput.trim()) return toast('Enter ABHA number or address');
      S.abhaBusy = true;
      render();
      try {
        const res = await api.linkAbha(S.abhaInput.trim());
        if (res.user) {
          S.user = res.user;
          api.setSession(api.getToken(), res.user);
        }
        toast(res.message || 'ABHA saved');
      } catch (err) {
        toast(err.message || 'ABHA linking failed');
      }
      S.abhaBusy = false;
      render();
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
      if (S.bookBusy) return;
      S.book.mode = $('#bkMode')?.value || S.book.mode;
      S.book.date = $('#bkDate')?.value || S.book.date;
      S.book.time = $('#bkTime')?.value || S.book.time;
      S.book.age = $('#bkAge')?.value || '';
      S.book.gender = $('#bkGender')?.value || 'F';
      S.book.chiefComplaint = $('#bkCc')?.value || '';
      S.book.teleConsent = !!$('#bkTeleConsent')?.checked;
      S.book.honestyConsent = !!$('#bkHonestyConsent')?.checked;
      if (!S.book.teleConsent || !S.book.honestyConsent) {
        return toast('Telemedicine consent and payment agreement are required');
      }
      try {
        const me = (api.getUser && api.getUser()) || S.user || {};
        const phoneOk = window.LavKareWhatsAppOtp
          ? !!LavKareWhatsAppOtp.normalizePhone(me.phone)
          : !!String(me.phone || '').trim();
        if (!phoneOk) {
          if (!window.LavKareGoogleSignIn) {
            return toast('Add a 10-digit mobile number in your profile before booking');
          }
          const saved = await LavKareGoogleSignIn.promptPhoneModal({
            title: 'Mobile number for booking',
            onSave: async (digits) => {
              const updated = await api.updateMe({ phone: digits });
              if (updated && updated.user) {
                api.setSession(api.getToken(), updated.user);
                S.user = updated.user;
              }
            },
          });
          if (!saved) return toast('Add a mobile number to continue booking');
        }
      } catch (err) {
        return toast(err.message || 'Could not save mobile number');
      }
      S.bookBusy = true;
      render();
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
        toast('Booking created — complete payment');
        await refresh();
        S.tab = 'pay';
      } catch (err) {
        toast(err.message || 'Booking failed');
      }
      S.bookBusy = false;
      render();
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
        toast(err.message || 'Could not load payment');
      }
      return;
    }
    if (act === 'pay-cashfree') {
      if (S.payBusy) return;
      if (!S.pay?.appointmentId) return toast('Missing appointment');
      if (typeof window.Cashfree !== 'function') {
        return toast('Payment SDK still loading — try again in a moment');
      }
      S.payBusy = true;
      render();
      try {
        const order = await api.createCashfreeOrder(S.pay.appointmentId);
        const mode = (order.mode || 'production').toLowerCase() === 'sandbox' ? 'sandbox' : 'production';
        const cashfree = window.Cashfree({ mode });
        await cashfree.checkout({
          paymentSessionId: order.payment_session_id,
          redirectTarget: '_self',
        });
      } catch (err) {
        toast(err.message || 'Could not start Cashfree checkout');
        S.payBusy = false;
        render();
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
      return;
    }
    if (act === 'reschedule') {
      const id = el.getAttribute('data-id');
      const a = S.appointments.find((x) => x.id === id);
      if (!a) return;
      const date = prompt('Preferred new date (YYYY-MM-DD)', a.date || todayISO());
      if (!date) return;
      const time = prompt('Preferred new time (HH:MM)', a.time || '10:30');
      if (!time) return;
      try {
        await api.requestReschedule(id, date, time);
        toast('Reschedule request sent');
        await refresh();
      } catch (err) {
        toast(err.message || 'Reschedule failed');
      }
      return;
    }
    if (act === 'print-rx') {
      const a = S.appointments.find((x) => x.id === el.getAttribute('data-id'));
      const rx = a?.prescription;
      if (!rx) return toast('No prescription');
      const payload = {
        date: rx.date || a.date || '',
        consultationId: rx.consultationId || a.bookingRef || a.id,
        patientName: a.patientName || rx.patientName || '',
        age: a.age || rx.age,
        gender: a.gender || rx.gender,
        chiefComplaint: a.chiefComplaint || rx.chiefComplaint || '',
        diagnosis: rx.diagnosis || '',
        meds: Array.isArray(rx.meds) ? rx.meds : [],
        advice: rx.advice || rx.specialAdvice || '',
        followUp: rx.followUp || '',
      };
      const profile = {
        name: a.doctorName || 'Doctor',
        qualification: a.doctorQualification || '',
        specialization: a.doctorSpecialization || '',
        regNo: a.doctorRegistration || '',
        clinicName: a.clinicName || '',
        clinicAddress: a.clinicAddress || '',
        username: a.doctorUsername || '',
        profileUrl: a.doctorProfileUrl || (a.doctorUsername ? `https://lavkare.in/d/${encodeURIComponent(a.doctorUsername)}` : ''),
        letterhead: { logoDataUrl: '/assets/lavkare-logo.png' },
      };
      if (window.LavKareRxLetterhead) {
        const ok = LavKareRxLetterhead.openPrint({ profile, rx: payload });
        if (!ok) toast('Allow pop-ups to print');
      } else {
        toast('Letterhead module unavailable');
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
