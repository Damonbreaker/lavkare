/* LavKare Coordinator — live Cloud Run / Postgres desk */
(function () {
  'use strict';

  if (window.LavKareAPI && !LavKareAPI.requireRole('coordinator')) return;

  const SHARED_KEY = 'lavkare-shared-clinic';
  const CO_KEY = 'lavkare-coordinator-phase2';
  const $ = (s, r) => (r || document).querySelector(s);

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function todayISO() { return new Date().toISOString().slice(0, 10); }
  function addDays(n) { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }
  function fmtTime(hhmm) {
    const [h, m] = String(hhmm || '00:00').split(':').map(Number);
    const ap = h >= 12 ? 'PM' : 'AM';
    const hh = ((h + 11) % 12) + 1;
    return `${hh}:${String(m).padStart(2, '0')} ${ap}`;
  }
  function uid(p) { return (p || 'id') + '-' + Math.random().toString(36).slice(2, 9); }

  const S = {
    ui: { tab: 'desk', showWalkIn: false },
    pendingDoctors: [],
    linkedDoctors: [],
    payouts: { doctors: [], totals: { unpaidToDoctors: 0, platformCommission: 0, settled: 0 } },
    shared: {
      doctorName: '',
      doctorId: 'LK-DOC-8492',
      doctorStatus: 'available',
      slotCapacity: 15,
      consultationFees: { online: 500, inClinic: 400 },
      appointments: [],
      notification: null,
      updatedAt: Date.now(),
    },
    requests: [],
    slotConfig: {
      activeDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      window1Start: '10:00',
      window1End: '13:00',
      window2Start: '17:00',
      window2End: '20:00',
      durationMin: 15,
      dailyMaxSlots: 15,
      blockedRanges: [],
    },
    bulk: {
      from: '11:00',
      to: '13:00',
      reason: 'Doctor Urgent Commitment',
      notices: [],
      impacted: [],
    },
    liveAlert: null,
  };

  let toastT;
  function toast(msg) {
    const t = $('#coToast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 2000);
  }
  function beep() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 740;
      gain.gain.value = 0.06;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      setTimeout(() => { osc.stop(); ctx.close(); }, 180);
    } catch (_) {}
  }

  function saveCoordinator() {
    try {
      localStorage.setItem(CO_KEY, JSON.stringify({
        requests: S.requests,
        slotConfig: S.slotConfig,
      }));
    } catch (_) {}
    if (window.LavKareAPI && LavKareAPI.isLoggedIn()) {
      S.requests.forEach((r) => {
        LavKareAPI.upsertBookingRequest(r).catch(() => undefined);
      });
    }
  }
  function loadCoordinator() {
    try {
      const raw = localStorage.getItem(CO_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (Array.isArray(d.requests)) S.requests = d.requests;
      if (d.slotConfig) S.slotConfig = { ...S.slotConfig, ...d.slotConfig };
    } catch (_) {}
  }
  function loadShared() {
    try {
      const raw = localStorage.getItem(SHARED_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        S.shared = { ...S.shared, ...d };
      }
    } catch (_) {}
  }
  function saveShared(meta) {
    S.shared.updatedAt = Date.now();
    if (meta && meta.notification) S.shared.notification = meta.notification;
    try { localStorage.setItem(SHARED_KEY, JSON.stringify(S.shared)); } catch (_) {}
    window.dispatchEvent(new CustomEvent('lavkare:shared-clinic-updated', { detail: S.shared }));
    if (window.LavKareAPI && LavKareAPI.isLoggedIn()) {
      LavKareAPI.putClinicState(S.shared).catch(() => undefined);
    }
  }

  async function hydrateFromApi() {
    if (!window.LavKareAPI || !LavKareAPI.isLoggedIn()) return;
    try {
      const me = await LavKareAPI.me();
      S.linkedDoctors = me.doctors || [];
      try {
        const pending = await LavKareAPI.listPendingDoctors();
        S.pendingDoctors = pending.doctors || [];
      } catch (_) { S.pendingDoctors = []; }
      const ap = await LavKareAPI.listAppointments();
      if (ap && Array.isArray(ap.appointments)) {
        S.shared.appointments = ap.appointments;
      }
      const state = await LavKareAPI.getClinicState().catch(() => null);
      if (state) {
        S.shared = {
          ...S.shared,
          doctorName: state.doctorName || S.shared.doctorName,
          doctorId: state.doctorId || S.shared.doctorId,
          doctorStatus: state.doctorStatus || S.shared.doctorStatus,
          slotCapacity: state.slotCapacity || S.shared.slotCapacity,
          consultationFees: state.consultationFees || S.shared.consultationFees,
          notification: state.notification,
          updatedAt: state.updatedAt || Date.now(),
        };
        try { localStorage.setItem(SHARED_KEY, JSON.stringify(S.shared)); } catch (_) {}
      }
      const req = await LavKareAPI.listBookingRequests().catch(() => null);
      if (req && Array.isArray(req.requests)) {
        S.requests = req.requests;
        saveCoordinator();
      }
      const payouts = await LavKareAPI.listCoordinatorPayouts().catch(() => null);
      if (payouts) {
        S.payouts = {
          doctors: payouts.doctors || [],
          totals: payouts.totals || { unpaidToDoctors: 0, platformCommission: 0, settled: 0 },
        };
      }
    } catch (err) {
      if (err.status === 401) {
        LavKareAPI.clearSession();
        location.replace('/login/?role=coordinator');
      }
    }
  }

  function seedIfNeeded() {
    // Prefer live API data; only seed empty local cache for offline preview
    if (window.LavKareAPI && LavKareAPI.isLoggedIn()) return;
    if (!Array.isArray(S.shared.appointments) || !S.shared.appointments.length) {
      S.shared.appointments = [
        {
          id: 'co-apt-1', patientName: 'Kiran Singh', age: 37, gender: 'M', weight: 74, chiefComplaint: 'Fever, cough',
          date: todayISO(), time: '10:30', mode: 'In-Clinic', status: 'upcoming',
          paymentStatus: 'pending_verification', feeAmount: 400, utrNumber: '893457120999', paymentScreenshotUrl: '',
          checkedInStatus: 'waiting_room', checkedInAt: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        },
        {
          id: 'co-apt-2', patientName: 'Pooja Nair', age: 29, gender: 'F', weight: 57, chiefComplaint: 'Migraine follow-up',
          date: todayISO(), time: '11:00', mode: 'Online Video', status: 'upcoming',
          paymentStatus: 'verified', feeAmount: 500, utrNumber: '992176345002', paymentScreenshotUrl: '',
          checkedInStatus: 'not_arrived',
        },
        {
          id: 'co-apt-3', patientName: 'Rakesh Tiwari', age: 46, gender: 'M', weight: 82, chiefComplaint: 'BP review',
          date: todayISO(), time: '11:30', mode: 'In-Clinic', status: 'upcoming',
          paymentStatus: 'pending_verification', feeAmount: 400, utrNumber: '731009254220', paymentScreenshotUrl: '',
          checkedInStatus: 'not_arrived',
        },
      ];
      saveShared();
    }
    if (!S.requests.length) {
      S.requests = [
        {
          id: uid('req'),
          patientName: 'Aditi Chauhan', age: 32, gender: 'F', phone: '+91 9810011122',
          mode: 'Online', preferredDate: todayISO(), preferredTime: '12:00',
          paymentNote: 'UTR Pending Doctor Check',
          reportStatus: 'Reports Verified (Genuine & Readable)', reportsMeta: 'CBC + Thyroid Panel (2 files)',
          status: 'incoming',
        },
        {
          id: uid('req'),
          patientName: 'Mohit Arora', age: 41, gender: 'M', phone: '+91 9899044455',
          mode: 'In-Clinic', preferredDate: addDays(1), preferredTime: '10:45',
          paymentNote: 'Fee Verified by Doctor',
          reportStatus: 'Blurry / Re-upload Needed', reportsMeta: 'Single image report',
          status: 'incoming',
        },
      ];
      saveCoordinator();
    }
    S.slotConfig.dailyMaxSlots = S.shared.slotCapacity || S.slotConfig.dailyMaxSlots;
  }

  function navBtn(v, label, icon) {
    return `<button class="co-navbtn" data-act="tab" data-v="${v}"${S.ui.tab === v ? ' aria-current="page"' : ''}>${icon}<span>${label}</span></button>`;
  }
  function icon(name) {
    const m = {
      desk: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7h18v10H3z"/><path d="M7 17v3M17 17v3"/></svg>',
      req: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8"/></svg>',
      slot: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18"/></svg>',
      approve: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
      pay: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 1v22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>',
    };
    return m[name] || '';
  }

  function inr(n) {
    return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  function payoutCsv() {
    const rows = [['doctor_name', 'doctor_id', 'payout_method', 'upi_id', 'account_holder', 'bank_account', 'ifsc', 'status', 'patient', 'gross', 'platform_fee_pct', 'platform_fee', 'doctor_net', 'cashfree_order_id', 'order_note', 'appointment_id', 'payout_utr', 'settled_at']];
    for (const d of S.payouts.doctors || []) {
      for (const it of d.items || []) {
        rows.push([
          d.doctorName || '',
          d.doctorId || '',
          d.payoutMethod || '',
          d.upiId || '',
          d.accountHolderName || '',
          d.bankAccountNumber || '',
          d.ifscCode || '',
          it.payoutStatus || it.status || '',
          it.patientName || '',
          it.grossAmount || 0,
          it.platformFeePercent || '',
          it.platformFee || 0,
          it.doctorNetAmount || 0,
          it.cashfreeOrderId || '',
          it.orderNote || '',
          it.appointmentId || '',
          it.payoutUtr || '',
          it.settledAt || it.paidAt || '',
        ].map((v) => `"${String(v).replace(/"/g, '""')}"`));
      }
    }
    return rows.map((r) => r.join(',')).join('\n');
  }

  function payoutDestHTML(d) {
    if (d.payoutMethod === 'bank') {
      return `<div class="co-fine">Bank <strong>${esc(d.accountHolderName || '—')}</strong>
        · A/C <code>${esc(d.bankAccountNumber || d.bankAccountMasked || '—')}</code>
        · IFSC <strong>${esc(d.ifscCode || '—')}</strong>
        ${d.bankAccountNumber ? `<button class="co-btn sm secondary" data-act="copy-text" data-text="${esc(d.bankAccountNumber)}" type="button">Copy A/C</button>` : ''}
        ${d.ifscCode ? `<button class="co-btn sm secondary" data-act="copy-text" data-text="${esc(d.ifscCode)}" type="button">Copy IFSC</button>` : ''}
      </div>`;
    }
    return `<div class="co-fine">UPI <strong>${esc(d.upiId || '—')}</strong>
      ${d.upiId ? `<button class="co-btn sm secondary" data-act="copy-upi" data-upi="${esc(d.upiId)}" type="button">Copy UPI</button>` : ''}
    </div>`;
  }

  function payoutsView() {
    const t = S.payouts.totals || {};
    const docs = (S.payouts.doctors || []).filter((d) => d.unpaidCount > 0 || (d.items || []).length);
    const unpaidDocs = docs.filter((d) => d.unpaidCount > 0);
    return `
      <p class="co-eyebrow">Admin payout ledger</p>
      <h1 class="co-h1">Doctor Payouts</h1>
      <p class="co-fine" style="margin-bottom:12px">Patient fees settle via Cashfree. Fee splits are snapshotted at payment. Pay doctors via their saved UPI/bank, then mark settled with the UTR.</p>
      <div class="co-strip" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:14px">
        <div class="co-card"><div class="co-fine">Total Unpaid to Doctors</div><strong style="font-size:22px">${esc(inr(t.unpaidToDoctors))}</strong></div>
        <div class="co-card"><div class="co-fine">Platform Commission Earned</div><strong style="font-size:22px">${esc(inr(t.platformCommission))}</strong></div>
        <div class="co-card"><div class="co-fine">Total Settled</div><strong style="font-size:22px">${esc(inr(t.settled))}</strong></div>
      </div>
      <div class="co-row" style="margin-bottom:12px;gap:8px;flex-wrap:wrap">
        <button class="co-btn sm secondary" data-act="export-payouts-csv" type="button">Download CSV ledger</button>
        <span class="co-pill ${unpaidDocs.length ? 'warn' : 'ok'}">${unpaidDocs.length} doctor(s) with pending payouts</span>
      </div>
      <div class="co-list">${docs.length ? docs.map((d) => `
        <div class="co-card co-stack">
          <div class="co-between">
            <strong>${esc(d.doctorName)}</strong>
            <span class="co-pill ${d.unpaidCount ? 'warn' : 'ok'}">${d.unpaidCount ? d.unpaidCount + ' pending' : 'cleared'}</span>
          </div>
          ${payoutDestHTML(d)}
          <div class="co-fine">Payable now <strong>${esc(inr(d.netPayable))}</strong> · Platform fee (pending) ${esc(inr(d.platformFeeTotal))} · Settled ${esc(inr(d.settledNet))}</div>
          ${d.unpaidCount ? `<button class="co-btn sm" data-act="mark-paid" data-doctor="${esc(d.doctorId)}">Mark as Settled (Enter UTR)</button>` : ''}
          <div style="overflow-x:auto;margin-top:8px">
            <table class="co-fine" style="width:100%;border-collapse:collapse;font-size:12px">
              <thead>
                <tr style="text-align:left;border-bottom:1px solid rgba(15,23,42,.12)">
                  <th style="padding:6px 4px">Date</th>
                  <th style="padding:6px 4px">Patient</th>
                  <th style="padding:6px 4px">Gross</th>
                  <th style="padding:6px 4px">Fee %</th>
                  <th style="padding:6px 4px">Net</th>
                  <th style="padding:6px 4px">Status</th>
                  <th style="padding:6px 4px">Cashfree order</th>
                </tr>
              </thead>
              <tbody>${(d.items || []).map((it) => `
                <tr style="border-top:1px solid rgba(15,23,42,.06);vertical-align:top">
                  <td style="padding:6px 4px;white-space:nowrap">${esc(it.date || '—')}</td>
                  <td style="padding:6px 4px">${esc(it.patientName || '—')}</td>
                  <td style="padding:6px 4px">${esc(inr(it.grossAmount))}</td>
                  <td style="padding:6px 4px">${esc(it.platformFeePercent != null ? it.platformFeePercent : 15)}% · ${esc(inr(it.platformFee))}</td>
                  <td style="padding:6px 4px"><strong>${esc(inr(it.doctorNetAmount))}</strong></td>
                  <td style="padding:6px 4px">${esc(it.payoutStatus || it.status)}${it.payoutUtr ? `<div>UTR ${esc(it.payoutUtr)}</div>` : ''}</td>
                  <td style="padding:6px 4px"><code style="word-break:break-all">${esc(it.cashfreeOrderId || '—')}</code></td>
                </tr>`).join('') || '<tr><td colspan="7" style="padding:6px 4px">None</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>`).join('') : '<div class="co-card"><p class="co-fine" style="margin:0">No Cashfree settlements yet. Paid consultations will appear here for doctor payouts.</p></div>'}
      </div>
      ${complianceFooter()}
    `;
  }

  function badgeHtml(badges) {
    const list = Array.isArray(badges) ? badges : [];
    if (!list.length) return '<span class="co-pill warn">Manual Review</span>';
    return list.map((b) => {
      const tone = b.tone === 'ok' ? 'ok' : (b.tone === 'bad' ? 'bad' : 'warn');
      return `<span class="co-pill ${tone}">${esc(b.label || b.key)}</span>`;
    }).join(' ');
  }

  function streamLabel(stream) {
    const map = {
      allopathy: 'Modern Medicine / Allopathy',
      dentistry: 'Dentistry',
      ayurveda: 'Ayurveda',
      homoeopathy: 'Homoeopathy',
      unani: 'Unani',
      siddha: 'Siddha',
      naturopathy: 'Naturopathy & Yoga',
      allied: 'Allied Clinical',
    };
    return map[String(stream || '').toLowerCase()] || (stream || '—');
  }

  function defaultLookup(stream) {
    const s = String(stream || '').toLowerCase();
    if (s === 'dentistry') return 'https://dciindia.gov.in/DentistsSearch.aspx';
    if (s === 'homoeopathy') return 'https://nrh.nch.org.in/onlinecrh/';
    if (s === 'ayurveda' || s === 'unani' || s === 'siddha' || s === 'naturopathy') return 'https://ncismindia.org/';
    if (s === 'allied') return 'https://rciregistration.nic.in/';
    return 'https://www.nmc.org.in/information-desk/indian-medical-register/';
  }

  function approvalsView() {
    const list = S.pendingDoctors || [];
    return `
      <p class="co-eyebrow">Registration gate · 3-tier verify</p>
      <h1 class="co-h1">Doctor Approvals</h1>
      <p class="co-fine" style="margin-bottom:12px">Review stream, auto-check badges, certificate, and official registry before approving. Rejected doctors cannot use clinical AI or write prescriptions.</p>
      <div class="co-list">${list.length ? list.map((d) => {
        const meta = d.verificationMeta || {};
        const ocr = meta.ocr || {};
        const nmc = meta.nmc || {};
        const badges = d.verificationBadges || meta.badges || [];
        const lookup = d.lookupUrl || meta.lookup_url || defaultLookup(d.medicalStream);
        const cert = (d.certificateUrls && d.certificateUrls[0]) || '';
        const certBtn = cert
          ? `<button class="co-btn sm secondary" data-act="view-cert" data-id="${esc(d.id)}">View Certificate</button>`
          : '<span class="co-fine">No certificate</span>';
        return `
        <div class="co-card co-stack">
          <div class="co-between"><strong>${esc(d.name)}</strong><span class="co-pill warn">pending</span></div>
          <div class="co-fine">@${esc(d.username || '')} · ${esc(d.phone || '')}</div>
          <div class="co-fine"><strong>Stream:</strong> ${esc(streamLabel(d.medicalStream))} · <strong>Qual:</strong> ${esc(d.qualification || '—')}</div>
          <div class="co-fine"><strong>Reg No:</strong> ${esc(d.registrationNumber || '—')} · <strong>Council:</strong> ${esc(d.registrationCouncil || '—')}${d.registrationYear ? ` · <strong>Year:</strong> ${esc(d.registrationYear)}` : ''}</div>
          <div class="co-fine"><strong>HPR ID:</strong> ${esc(d.hprId || '—')} · Spec: ${esc(d.specialization || '—')}</div>
          <div class="co-row" style="flex-wrap:wrap;gap:6px;margin:4px 0">${badgeHtml(badges)}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
            <div class="co-fine" style="background:rgba(15,23,42,.03);padding:8px;border-radius:10px">
              <strong>Submitted</strong><br>
              Name: ${esc(d.name)}<br>
              Reg: ${esc(d.registrationNumber || '—')}<br>
              Degree: ${esc(d.qualification || '—')}<br>
              Council: ${esc(d.registrationCouncil || '—')}
            </div>
            <div class="co-fine" style="background:rgba(15,23,42,.03);padding:8px;border-radius:10px">
              <strong>Extracted (NMC / OCR)</strong><br>
              Name: ${esc(nmc.official_name || ocr.extracted_name || '—')}<br>
              Reg: ${esc(ocr.extracted_reg_no || '—')}<br>
              Degree: ${esc(ocr.extracted_degree || '—')}<br>
              Council: ${esc(ocr.extracted_council || '—')}
              ${meta.qr_verified_url || meta.qr?.qr_verified_url ? `<br>QR: <a href="${esc(meta.qr_verified_url || meta.qr.qr_verified_url)}" target="_blank" rel="noopener">open</a>` : ''}
            </div>
          </div>
          <div class="co-row" style="flex-wrap:wrap;gap:8px">
            ${certBtn}
            <a class="co-btn sm secondary" href="${esc(lookup)}" target="_blank" rel="noopener">Official Registry Lookup</a>
            <button class="co-btn sm secondary" data-act="rerun-verify" data-id="${esc(d.id)}">Re-run Auto-Check</button>
            <button class="co-btn sm" data-act="approve-doc" data-id="${esc(d.id)}">Approve</button>
            <button class="co-btn sm secondary" data-act="reject-doc" data-id="${esc(d.id)}">Reject</button>
          </div>
        </div>`;
      }).join('') : '<div class="co-card"><p class="co-fine" style="margin:0">No doctors awaiting approval.</p></div>'}
      </div>
      ${complianceFooter()}
    `;
  }

  function complianceFooter() {
    if (window.LavKareLegal) return LavKareLegal.footerHTML('co-foot');
    return `<footer class="co-foot">LavKare · Udyam UDYAM-UP-29-0271619 · <a href="/contact.html">Grievance</a></footer>`;
  }

  function waBtn(a, kind) {
    if (!window.LavKareLegal) return '';
    const phone = a.patientPhone || a.phone || '';
    if (!phone) return '';
    let text = '';
    if (kind === 'confirm') {
      text = `LavKare: Appointment ${a.bookingRef || ''} confirmed for ${a.date} ${fmtTime(a.time)} with ${S.shared.doctorName}. Open the patient app to Check In.`;
    } else if (kind === 'checkin') {
      text = `LavKare reminder: Please Check In (opens 15 min before ${fmtTime(a.time)}). Ref ${a.bookingRef || ''}.`;
    } else if (kind === 'meet') {
      text = `LavKare: Your Meet link for ${fmtTime(a.time)} is now available in the patient app. Ref ${a.bookingRef || ''}.`;
    }
    return LavKareLegal.waButton(phone, text, 'WhatsApp', 'co-btn sm secondary');
  }

  function todaysAppointments() {
    return S.shared.appointments.filter((a) => a.date === todayISO() && !['cancelled', 'rejected_unpaid', 'rejected_refund_due'].includes(a.status));
  }
  function bookedCount() {
    return todaysAppointments().filter((a) => !['cancelled'].includes(a.status)).length;
  }
  function remainingSlots() { return Math.max((S.slotConfig.dailyMaxSlots || 15) - bookedCount(), 0); }
  function isCheckedIn(a) {
    return a.status === 'checked_in' || a.checkedInStatus === 'waiting_room';
  }

  function statusBanner() {
    const st = S.shared.doctorStatus || 'available';
    if (st === 'in_consultation') {
      const active = todaysAppointments().find((a) => a.status === 'in_consultation') || todaysAppointments()[0];
      return `<div class="co-card"><div class="co-row"><span class="co-pill warn">IN CONSULTATION</span><strong>${esc(S.shared.doctorName)} with ${esc(active ? active.patientName : 'patient')}</strong></div></div>`;
    }
    if (st === 'away') {
      return `<div class="co-card"><div class="co-row"><span class="co-pill bad">AWAY / DELAYED</span><strong>${esc(S.shared.doctorName)} is temporarily unavailable</strong></div></div>`;
    }
    return `<div class="co-card"><div class="co-row"><span class="co-pill ok">FREE / READY</span><strong>${esc(S.shared.doctorName)} can take next patient</strong></div></div>`;
  }

  function liveDeskView() {
    const done = bookedCount();
    const cap = S.slotConfig.dailyMaxSlots || 15;
    const waiting = todaysAppointments().filter(isCheckedIn);
    const pct = Math.min(100, Math.round((done / Math.max(cap, 1)) * 100));
    const nextWaiting = waiting[0];
    const linked = (S.linkedDoctors || []).map((d) => `@${esc(d.username || '')} ${esc(d.name)}`).join(' · ') || 'None linked yet';
    return `
      <p class="co-eyebrow">Real-time clinic floor</p>
      <h1 class="co-h1">Live Desk</h1>
      <div class="co-fine" style="margin-bottom:10px">Linked doctors: ${linked}</div>
      ${statusBanner()}
      ${S.liveAlert ? `<div class="co-alert pulse">
        <strong>${esc(S.liveAlert.text)}</strong>
        <button class="co-btn sm" data-act="send-next">Send Next Checked-In Patient</button>
      </div>` : ''}
      <div class="co-card co-stack">
        <div class="co-between">
          <strong>${done} / ${cap} Slots Booked · ${remainingSlots()} Remaining</strong>
          <button class="co-btn sm secondary" data-act="share-slot-status">Copy / Share Live Slot Status</button>
        </div>
        <div class="co-meter"><span style="width:${pct}%"></span></div>
      </div>
      <div class="co-card">
        <h2 class="co-h2">Check-In Queue · Delays · Meet Release</h2>
        <div class="co-list">${todaysAppointments().map((a) => `
          <div class="co-item"${isCheckedIn(a) ? ' style="outline:2px solid rgba(11,110,121,.35);background:rgba(11,110,121,.06)"' : ''}>
            <div class="co-between">
              <strong>${esc(a.patientName)}${isCheckedIn(a) ? ' · LIVE' : ''}</strong>
              <span class="co-pill ${a.mode==='In-Clinic'?'soft':'ok'}">${esc(a.mode)}</span>
            </div>
            <div class="co-fine">${esc(fmtTime(a.time))} · ${esc(a.status)} · ${esc(a.paymentStatus)} · Ref ${esc(a.bookingRef || '')}</div>
            ${a.rescheduleStatus === 'pending' ? `<div class="co-fine" style="margin-top:6px"><strong>Reschedule →</strong> ${esc(a.requestedDate || '')} ${esc(fmtTime(a.requestedTime || ''))}
              · ${esc(a.rescheduleWindow === 'gte_6h' ? '≥6h (refund if rejected)' : '2–6h (non-refundable if rejected)')}</div>
              <div class="co-row" style="margin-top:6px">
                <button class="co-btn sm" data-act="reschedule-approve" data-id="${esc(a.id)}">Approve reschedule</button>
                <button class="co-btn sm secondary" data-act="reschedule-reject" data-id="${esc(a.id)}">Reject reschedule</button>
              </div>` : ''}
            <div class="co-fine">${esc(a.chiefComplaint || '')}${a.delayMinutes ? ` · Delay +${esc(a.delayMinutes)}m` : ''}</div>
            <div class="co-row" style="flex-wrap:wrap">
              ${isCheckedIn(a)
                ? `<span class="co-pill warn">Checked in</span><button class="co-btn sm" data-act="send-to-doctor" data-id="${esc(a.id)}">Send to Doctor</button>`
                : `<button class="co-btn sm secondary" data-act="final-checkin" data-id="${esc(a.id)}">Mark waiting</button>`}
              <button class="co-btn sm secondary" data-act="co-delay" data-id="${esc(a.id)}" data-m="10">+10m</button>
              <button class="co-btn sm secondary" data-act="co-delay" data-id="${esc(a.id)}" data-m="20">+20m</button>
              ${a.paymentStatus === 'verified' && String(a.mode).includes('Online') && !a.meetReleasedAt
                ? `<button class="co-btn sm" data-act="co-release-meet" data-id="${esc(a.id)}">Share Meet Link</button>`
                : (a.meetReleasedAt ? `<span class="co-pill ok">Meet shared</span>` : '')}
              ${waBtn(a, a.meetReleasedAt ? 'meet' : (a.paymentStatus === 'verified' ? 'checkin' : 'confirm'))}
            </div>
          </div>`).join('') || '<div class="co-fine">No appointments loaded from API yet.</div>'}</div>
      </div>
      ${nextWaiting ? `<div class="co-card"><strong>Next waiting:</strong> ${esc(nextWaiting.patientName)} · ${esc(fmtTime(nextWaiting.time))}</div>` : ''}
      ${complianceFooter()}
    `;
  }

  function requestsView() {
    return `
      <p class="co-eyebrow">Incoming booking operations</p>
      <h1 class="co-h1">Booking Triage</h1>
      <div class="co-row" style="margin-bottom:10px">
        <button class="co-btn" data-act="open-walkin">+ Add Walk-In / Phone Booking</button>
      </div>
      <div class="co-list">${S.requests.filter((r) => r.status !== 'closed').map((r) => `
        <div class="co-card co-stack">
          <div class="co-between"><strong>${esc(r.patientName)}</strong><span class="co-pill ${r.mode==='Online'?'ok':'soft'}">${esc(r.mode)}</span></div>
          <div class="co-fine">${esc(r.age)}y / ${esc(r.gender)} · ${esc(r.phone)} · Preferred ${esc(r.preferredDate)} ${esc(fmtTime(r.preferredTime))}</div>
          <div class="co-row"><span class="co-pill warn">${esc(r.paymentNote)}</span><span class="co-fine">Payment verification belongs to Doctor</span></div>
          <div class="co-field">
            <label>Uploaded Reports Verification</label>
            <select data-act="report-status" data-id="${esc(r.id)}">
              ${['Reports Verified (Genuine & Readable)','Blurry / Re-upload Needed','No Reports Attached'].map((s) => `<option ${r.reportStatus===s?'selected':''}>${s}</option>`).join('')}
            </select>
            <div class="co-fine">${esc(r.reportsMeta || 'No metadata')}</div>
          </div>
          <div class="co-row" style="flex-wrap:wrap">
            <button class="co-btn sm" data-act="approve-lock" data-id="${esc(r.id)}">Approve & Lock Slot</button>
            <button class="co-btn sm secondary" data-act="reschedule" data-id="${esc(r.id)}">Reschedule</button>
          </div>
        </div>`).join('')}</div>
      ${S.ui.showWalkIn ? walkInModal() : ''}
      ${complianceFooter()}
    `;
  }

  function walkInModal() {
    return `<div class="co-card" style="position:sticky;bottom:12px;border:1px solid rgba(11,110,121,.25)">
      <h2 class="co-h2">Add Walk-In / Phone Booking</h2>
      <div class="co-grid2">
        <div class="co-field"><label>Name</label><input id="wName" placeholder="Patient name"></div>
        <div class="co-field"><label>Phone</label><input id="wPhone" placeholder="+91..."></div>
        <div class="co-field"><label>Age</label><input id="wAge" type="number" min="1" value="30"></div>
        <div class="co-field"><label>Gender</label><select id="wGender"><option>F</option><option>M</option><option>Other</option></select></div>
        <div class="co-field"><label>Mode</label><select id="wMode"><option>In-Clinic</option><option>Online</option></select></div>
        <div class="co-field"><label>Time</label><input id="wTime" type="time" value="12:00"></div>
      </div>
      <div class="co-row">
        <button class="co-btn sm" data-act="save-walkin">Save</button>
        <button class="co-btn sm secondary" data-act="close-walkin">Close</button>
      </div>
    </div>`;
  }

  function buildSlots() {
    const cfg = S.slotConfig;
    const start = cfg.window1Start;
    const end = cfg.window1End;
    const mins = Math.max(5, Number(cfg.durationMin || 15));
    function toM(t) { const [h, m] = t.split(':').map(Number); return h * 60 + m; }
    function toT(n) { return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; }
    const arr = [];
    for (let t = toM(start); t < toM(end); t += mins) arr.push(toT(t));
    for (let t = toM(cfg.window2Start); t < toM(cfg.window2End); t += mins) arr.push(toT(t));
    return arr;
  }

  function slotClass(t) {
    const ap = todaysAppointments().find((a) => a.time === t && a.status !== 'cancelled');
    if (ap) return 'booked';
    const blocked = S.slotConfig.blockedRanges.some((b) => t >= b.from && t < b.to);
    return blocked ? 'blocked' : 'available';
  }

  function slotsView() {
    const slots = buildSlots().slice(0, S.slotConfig.dailyMaxSlots);
    return `
      <p class="co-eyebrow">Capacity & emergency control</p>
      <h1 class="co-h1">Slot & Schedule Manager</h1>
      <div class="co-card">
        <h2 class="co-h2">Doctor Consultation Window & Daily Cap</h2>
        <div class="co-field">
          <label>Active Consultation Days</label>
          <div class="co-row" style="flex-wrap:wrap">
            ${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((d) => `<button class="co-btn sm ${S.slotConfig.activeDays.includes(d) ? '' : 'secondary'}" data-act="toggle-day" data-v="${d}">${d}</button>`).join('')}
          </div>
        </div>
        <div class="co-grid2">
          <div class="co-field"><label>Window 1 Start</label><input type="time" data-slot="window1Start" value="${esc(S.slotConfig.window1Start)}"></div>
          <div class="co-field"><label>Window 1 End</label><input type="time" data-slot="window1End" value="${esc(S.slotConfig.window1End)}"></div>
          <div class="co-field"><label>Window 2 Start</label><input type="time" data-slot="window2Start" value="${esc(S.slotConfig.window2Start)}"></div>
          <div class="co-field"><label>Window 2 End</label><input type="time" data-slot="window2End" value="${esc(S.slotConfig.window2End)}"></div>
          <div class="co-field"><label>Slot Duration (mins)</label><input type="number" min="5" step="5" data-slot="durationMin" value="${esc(S.slotConfig.durationMin)}"></div>
          <div class="co-field"><label>Daily Max Slots</label><input type="number" min="1" max="30" data-slot="dailyMaxSlots" value="${esc(S.slotConfig.dailyMaxSlots)}"></div>
        </div>
        <button class="co-btn sm secondary" data-act="save-slot-config">Save Slot Setup</button>
      </div>
      <div class="co-card">
        <h2 class="co-h2">Visual Slot Grid</h2>
        <div class="co-slot-grid">${slots.map((t) => `<div class="co-slot ${slotClass(t)}">${esc(fmtTime(t))}<br><span class="co-fine">${slotClass(t)}</span></div>`).join('')}</div>
      </div>
      <div class="co-card co-stack">
        <h2 class="co-h2">Urgent Doctor Unavailability / Bulk Reschedule</h2>
        <div class="co-grid2">
          <div class="co-field"><label>Unavailable From</label><input type="time" data-bulk="from" value="${esc(S.bulk.from)}"></div>
          <div class="co-field"><label>Unavailable To</label><input type="time" data-bulk="to" value="${esc(S.bulk.to)}"></div>
          <div class="co-field"><label>Reason</label><select data-bulk="reason">
            ${['Doctor Urgent Commitment','Slot Full','Report Re-upload Needed'].map((r) => `<option ${S.bulk.reason===r?'selected':''}>${r}</option>`).join('')}
          </select></div>
        </div>
        <button class="co-btn sm secondary" data-act="preview-impacted">Preview Impacted Patients</button>
        ${S.bulk.impacted.length ? `<div class="co-list">${S.bulk.impacted.map((x) => `<div class="co-item"><strong>${esc(x.patientName)}</strong><div class="co-fine">${esc(fmtTime(x.oldTime))} → ${esc(fmtTime(x.newTime || x.oldTime))}</div></div>`).join('')}</div>` : ''}
        <button class="co-btn" data-act="shift-reschedule">Shift / Reschedule Affected Appointments</button>
        ${S.bulk.notices.length ? `<div class="co-card" style="background:#fff"><strong>Ready-to-send notices</strong><div class="co-list">${S.bulk.notices.map((n) => `<div class="co-fine">${esc(n)}</div>`).join('')}</div></div>` : ''}
      </div>
      ${complianceFooter()}
    `;
  }

  function render() {
    const root = $('#coApp');
    if (!root) return;
    root.innerHTML = `
      <div class="co-shell">
        <header class="co-head"><img src="/assets/lavkare-logo.png" alt="LavKare"><span>Doctor Coordinator · Phase 2</span></header>
        <div class="co-layout">
          <nav class="co-rail">
            ${navBtn('desk','Desk',icon('desk'))}
            ${navBtn('approvals','Approvals',icon('approve'))}
            ${navBtn('requests','Requests',icon('req'))}
            ${navBtn('payouts','Payouts',icon('pay'))}
            ${navBtn('slots','Slots',icon('slot'))}
          </nav>
          <main class="co-main">
            <section class="co-scroll">
              ${S.ui.tab === 'desk' ? liveDeskView()
                : S.ui.tab === 'approvals' ? approvalsView()
                  : S.ui.tab === 'requests' ? requestsView()
                    : S.ui.tab === 'payouts' ? payoutsView()
                      : slotsView()}
            </section>
          </main>
        </div>
        <nav class="co-bottom">
          ${navBtn('desk','Desk',icon('desk'))}
          ${navBtn('approvals','Approvals',icon('approve'))}
          ${navBtn('requests','Requests',icon('req'))}
          ${navBtn('payouts','Payouts',icon('pay'))}
          ${navBtn('slots','Slots',icon('slot'))}
        </nav>
      </div>
      <div class="co-toast" id="coToast"></div>
    `;
  }

  function approveAndLock(req) {
    if (remainingSlots() <= 0) return toast('Daily slot cap reached');
    const fee = req.mode === 'Online' ? (S.shared.consultationFees.online || 500) : (S.shared.consultationFees.inClinic || 400);
    S.shared.appointments.push({
      id: uid('apt'),
      patientName: req.patientName,
      age: req.age,
      gender: req.gender,
      weight: 0,
      chiefComplaint: 'Triage booking',
      date: req.preferredDate,
      time: req.preferredTime,
      mode: req.mode === 'Online' ? 'Online Video' : 'In-Clinic',
      status: 'upcoming',
      paymentStatus: req.paymentNote.includes('Verified') ? 'verified' : 'pending_verification',
      feeAmount: fee,
      utrNumber: req.paymentNote.includes('Verified') ? 'BY-DOCTOR' : '',
      paymentScreenshotUrl: '',
      checkedInStatus: 'not_arrived',
    });
    req.status = 'closed';
    saveShared();
    saveCoordinator();
    toast('Slot approved and locked');
    render();
  }

  function nextOpenSlot(after) {
    const slots = buildSlots().slice(0, S.slotConfig.dailyMaxSlots);
    return slots.find((t) => t > after && !todaysAppointments().some((a) => a.time === t && a.status !== 'cancelled')) || slots[slots.length - 1];
  }

  function onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.getAttribute('data-act');
    const id = b.getAttribute('data-id');

    if (act === 'tab') { S.ui.tab = b.getAttribute('data-v'); render(); return; }
    if (act === 'copy-upi') {
      const upi = b.getAttribute('data-upi') || '';
      (async () => {
        try { await navigator.clipboard.writeText(upi); toast('UPI ID copied'); }
        catch (_) { toast(upi); }
      })();
      return;
    }
    if (act === 'export-payouts-csv') {
      const csv = payoutCsv();
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lavkare-doctor-payouts-${todayISO()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast('CSV ledger downloaded');
      return;
    }
    if (act === 'copy-text') {
      const text = b.getAttribute('data-text') || '';
      if (!text) return;
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Copied')).catch(() => toast(text));
      else toast(text);
      return;
    }
    if (act === 'mark-paid') {
      const doctorId = b.getAttribute('data-doctor');
      const doc = (S.payouts.doctors || []).find((d) => d.doctorId === doctorId);
      if (!doc) return;
      const pendingIds = (doc.items || [])
        .filter((it) => {
          const s = String(it.payoutStatus || it.status || '').toLowerCase();
          return s === 'pending' || s === 'processing';
        })
        .map((it) => it.id);
      if (!pendingIds.length) return toast('Nothing pending');
      const dest = doc.payoutMethod === 'bank'
        ? `${doc.accountHolderName || 'account'} / ${doc.bankAccountNumber || doc.bankAccountMasked || ''} / ${doc.ifscCode || ''}`
        : (doc.upiId || 'their UPI');
      const utr = prompt(`Mark as Settled — enter UTR after paying ${doc.doctorName} ${inr(doc.netPayable)} to ${dest}`, '');
      if (!utr || String(utr).trim().length < 6) return toast('Valid UTR required');
      (async () => {
        try {
          const res = await LavKareAPI.settleCoordinatorPayouts(pendingIds, String(utr).trim());
          S.payouts = {
            doctors: res.doctors || [],
            totals: res.totals || S.payouts.totals,
          };
          toast('Marked as settled');
          render();
        } catch (err) {
          toast(err.message || 'Settle failed');
        }
      })();
      return;
    }
    if (act === 'view-cert') {
      const doc = (S.pendingDoctors || []).find((d) => d.id === id);
      const url = doc && doc.certificateUrls && doc.certificateUrls[0];
      if (!url) return toast('No certificate on file');
      window.open(url, '_blank', 'noopener');
      return;
    }
    if (act === 'rerun-verify') {
      (async () => {
        try {
          toast('Running auto-check…');
          const res = await LavKareAPI.verifyDoctorRegistration(id);
          const updated = res.doctor || {};
          S.pendingDoctors = (S.pendingDoctors || []).map((d) => {
            if (d.id !== id) return d;
            return {
              ...d,
              ...updated,
              verificationMeta: res.verificationMeta || updated.verificationMeta || d.verificationMeta,
              verificationBadges: res.badges || updated.verificationBadges || d.verificationBadges,
            };
          });
          toast('Auto-check complete');
          render();
        } catch (err) {
          toast(err.message || 'Auto-check failed');
        }
      })();
      return;
    }
    if (act === 'approve-doc' || act === 'reject-doc') {
      const status = act === 'approve-doc' ? 'approved' : 'rejected';
      (async () => {
        try {
          await LavKareAPI.verifyDoctor(id, status);
          S.pendingDoctors = (S.pendingDoctors || []).filter((d) => d.id !== id);
          toast(status === 'approved' ? 'Doctor approved' : 'Doctor rejected');
          render();
        } catch (err) {
          toast(err.message || 'Verification failed');
        }
      })();
      return;
    }
    if (act === 'share-slot-status') {
      const msg = `Dr. ${S.shared.doctorName} — ${bookedCount()}/${S.slotConfig.dailyMaxSlots} slots filled today, ${remainingSlots()} slots remaining for ${todayISO()}.`;
      if (navigator.share) navigator.share({ text: msg }).catch(() => {});
      if (navigator.clipboard) navigator.clipboard.writeText(msg).then(() => toast('Live slot status copied'));
      return;
    }
    if (act === 'final-checkin') {
      const a = S.shared.appointments.find((x) => x.id === id);
      if (!a) return;
      (async () => {
        try {
          const res = await LavKareAPI.patchAppointment(id, {
            status: 'checked_in',
            checkedInStatus: 'waiting_room',
            checkedInAt: new Date().toISOString(),
          });
          Object.assign(a, res);
          toast('Marked waiting');
          render();
        } catch (err) {
          a.checkedInStatus = 'waiting_room';
          a.status = 'checked_in';
          a.checkedInAt = new Date().toISOString();
          saveShared();
          toast(err.message || 'Checked in locally');
          render();
        }
      })();
      return;
    }
    if (act === 'co-delay') {
      const minutes = Number(b.getAttribute('data-m') || 10);
      (async () => {
        try {
          const res = await LavKareAPI.setDelay(id, minutes, `Running ${minutes} minutes late`);
          const a = S.shared.appointments.find((x) => x.id === id);
          if (a && res.appointment) Object.assign(a, res.appointment);
          toast(`Delay +${minutes}m`);
          render();
        } catch (err) {
          toast(err.message || 'Delay failed');
        }
      })();
      return;
    }
    if (act === 'co-release-meet') {
      (async () => {
        try {
          const res = await LavKareAPI.releaseMeet(id);
          const a = S.shared.appointments.find((x) => x.id === id);
          if (a && res.appointment) Object.assign(a, res.appointment);
          toast('Meet link shared with patient');
          render();
        } catch (err) {
          toast(err.message || 'Meet release failed');
        }
      })();
      return;
    }
    if (act === 'reschedule-approve' || act === 'reschedule-reject') {
      const decision = act === 'reschedule-approve' ? 'approved' : 'rejected';
      (async () => {
        try {
          const res = await LavKareAPI.decideReschedule(id, decision);
          const a = S.shared.appointments.find((x) => x.id === id);
          if (a && res.appointment) Object.assign(a, res.appointment);
          toast(decision === 'approved' ? 'Reschedule approved' : 'Reschedule rejected');
          render();
        } catch (err) {
          toast(err.message || 'Reschedule decision failed');
        }
      })();
      return;
    }
    if (act === 'send-to-doctor' || act === 'send-next') {
      const waiting = todaysAppointments().filter(isCheckedIn);
      const target = act === 'send-to-doctor' ? S.shared.appointments.find((x) => x.id === id) : waiting[0];
      if (!target) return toast('No waiting patient');
      target.checkedInStatus = 'sent_to_doctor';
      target.status = 'in_consult';
      S.shared.appointments = [target].concat(S.shared.appointments.filter((x) => x.id !== target.id));
      S.liveAlert = null;
      LavKareAPI.patchAppointment(target.id, { status: 'in_consult', checkedInStatus: 'sent_to_doctor' }).catch(() => undefined);
      saveShared();
      toast(`${target.patientName} sent to doctor queue`);
      render();
      return;
    }
    if (act === 'open-walkin') { S.ui.showWalkIn = true; render(); return; }
    if (act === 'close-walkin') { S.ui.showWalkIn = false; render(); return; }
    if (act === 'save-walkin') {
      const name = ($('#wName') && $('#wName').value.trim()) || '';
      if (!name) return toast('Patient name required');
      const req = {
        id: uid('req'),
        patientName: name,
        age: Number((($('#wAge') || {}).value) || 30),
        gender: ($('#wGender') || {}).value || 'F',
        phone: ($('#wPhone') || {}).value || '',
        mode: ($('#wMode') || {}).value || 'In-Clinic',
        preferredDate: todayISO(),
        preferredTime: ($('#wTime') || {}).value || '12:00',
        paymentNote: 'UTR Pending Doctor Check',
        reportStatus: 'No Reports Attached',
        reportsMeta: 'Walk-in registration',
        status: 'incoming',
      };
      S.requests.unshift(req);
      S.ui.showWalkIn = false;
      saveCoordinator();
      toast('Walk-in request added');
      render();
      return;
    }
    if (act === 'approve-lock') {
      const req = S.requests.find((x) => x.id === id);
      if (req) approveAndLock(req);
      return;
    }
    if (act === 'reschedule') {
      const req = S.requests.find((x) => x.id === id);
      if (!req) return;
      const reason = prompt('Reschedule reason (Doctor Urgent Commitment / Slot Full / Report Re-upload Needed)', 'Slot Full') || 'Slot Full';
      const suggested = nextOpenSlot(req.preferredTime);
      const picked = prompt('Pick new slot (HH:MM)', suggested) || suggested;
      req.preferredTime = picked;
      req.reportStatus = reason === 'Report Re-upload Needed' ? 'Blurry / Re-upload Needed' : req.reportStatus;
      saveCoordinator();
      toast(`Rescheduled to ${fmtTime(picked)} (${reason})`);
      render();
      return;
    }
    if (act === 'toggle-day') {
      const d = b.getAttribute('data-v');
      const i = S.slotConfig.activeDays.indexOf(d);
      if (i >= 0) S.slotConfig.activeDays.splice(i, 1);
      else S.slotConfig.activeDays.push(d);
      render();
      return;
    }
    if (act === 'save-slot-config') {
      S.shared.slotCapacity = Number(S.slotConfig.dailyMaxSlots || 15);
      saveCoordinator();
      saveShared();
      toast('Slot setup saved');
      return;
    }
    if (act === 'preview-impacted') {
      const imp = todaysAppointments().filter((a) => a.time >= S.bulk.from && a.time < S.bulk.to && a.status === 'upcoming');
      S.bulk.impacted = imp.map((a) => ({ id: a.id, patientName: a.patientName, oldTime: a.time, newTime: nextOpenSlot(a.time) }));
      render();
      return;
    }
    if (act === 'shift-reschedule') {
      const imp = todaysAppointments().filter((a) => a.time >= S.bulk.from && a.time < S.bulk.to && a.status === 'upcoming');
      S.bulk.notices = [];
      imp.forEach((a) => {
        const old = a.time;
        const nxt = nextOpenSlot(old);
        a.time = nxt;
        S.bulk.notices.push(`Dear ${a.patientName}, your appointment has been rescheduled from ${fmtTime(old)} to ${fmtTime(nxt)} due to ${S.bulk.reason}.`);
      });
      S.slotConfig.blockedRanges.push({ from: S.bulk.from, to: S.bulk.to, reason: S.bulk.reason });
      S.shared.doctorStatus = 'away';
      saveCoordinator();
      saveShared();
      toast('Affected appointments shifted');
      render();
      return;
    }
  }

  function onChange(e) {
    const t = e.target;
    if (t.matches('[data-act="report-status"]')) {
      const req = S.requests.find((r) => r.id === t.getAttribute('data-id'));
      if (!req) return;
      req.reportStatus = t.value;
      saveCoordinator();
      return;
    }
    if (t.matches('[data-slot]')) {
      S.slotConfig[t.getAttribute('data-slot')] = t.value;
      return;
    }
    if (t.matches('[data-bulk]')) {
      S.bulk[t.getAttribute('data-bulk')] = t.value;
      return;
    }
  }

  function handleSharedEvent(nextShared) {
    const prevStatus = S.shared.doctorStatus;
    const prevTs = (S.shared.notification && S.shared.notification.ts) || 0;
    S.shared = { ...S.shared, ...nextShared };
    S.slotConfig.dailyMaxSlots = S.shared.slotCapacity || S.slotConfig.dailyMaxSlots;
    const note = S.shared.notification;
    if (note && note.ts && note.ts > prevTs) {
      S.liveAlert = { text: note.text, ts: note.ts };
      beep();
    } else if (prevStatus === 'in_consultation' && S.shared.doctorStatus === 'available') {
      const name = (S.shared.appointments.find((a) => a.status === 'completed') || {}).patientName || 'patient';
      S.liveAlert = { text: `Dr. ${S.shared.doctorName} just ended session with ${name} — Doctor is now FREE`, ts: Date.now() };
      beep();
    }
    render();
  }

  async function init() {
    loadCoordinator();
    loadShared();
    seedIfNeeded();
    await hydrateFromApi();
    render();
    if (window.LavKareAPI) LavKareAPI.enablePush().catch(() => undefined);
    // Poll Cloud Run clinic state so cross-device updates appear without same-origin storage events
    setInterval(() => { hydrateFromApi().then(() => render()).catch(() => undefined); }, 8000);
    window.addEventListener('storage', (e) => {
      if (e.key === SHARED_KEY && e.newValue) {
        try { handleSharedEvent(JSON.parse(e.newValue)); } catch (_) {}
      }
    });
    window.addEventListener('lavkare:shared-clinic-updated', (e) => {
      if (e.detail) handleSharedEvent(e.detail);
    });
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onChange);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
