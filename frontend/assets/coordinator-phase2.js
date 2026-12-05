/* LavKare Phase 2: Doctor Coordinator Interface */
(function () {
  'use strict';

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
    shared: {
      doctorName: 'Dr. Ananya Mehra',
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
      const state = await LavKareAPI.getClinicState();
      if (state) {
        S.shared = { ...S.shared, ...state };
        try { localStorage.setItem(SHARED_KEY, JSON.stringify(S.shared)); } catch (_) {}
      }
      const req = await LavKareAPI.listBookingRequests().catch(() => null);
      if (req && Array.isArray(req.requests) && req.requests.length) {
        S.requests = req.requests;
        saveCoordinator();
      }
    } catch (_) {}
  }

  function seedIfNeeded() {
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
    };
    return m[name] || '';
  }

  function complianceFooter() {
    return `<footer class="co-foot">
      <div><strong>Operated by: JATIN PRATAP SINGH · LAVKARE</strong></div>
      <div><a href="mailto:jatinpratapsingh123@gmail.com">jatinpratapsingh123@gmail.com</a> · <a href="tel:+917905104118">+91 7905104118</a></div>
      <div>Ghaziabad, Uttar Pradesh, India</div>
      <div><a href="/privacy.html">Privacy Policy</a> · <a href="/terms.html">Terms of Use</a> · <a href="/disclaimer.html">Medical Disclaimer</a></div>
    </footer>`;
  }

  function todaysAppointments() {
    return S.shared.appointments.filter((a) => a.date === todayISO() && a.status !== 'cancelled');
  }
  function bookedCount() { return todaysAppointments().filter((a) => a.status === 'upcoming' || a.status === 'completed').length; }
  function remainingSlots() { return Math.max((S.slotConfig.dailyMaxSlots || 15) - bookedCount(), 0); }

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
    const waiting = todaysAppointments().filter((a) => a.checkedInStatus === 'waiting_room');
    const pct = Math.min(100, Math.round((done / Math.max(cap, 1)) * 100));
    const nextWaiting = waiting[0];
    return `
      <p class="co-eyebrow">Real-time clinic floor</p>
      <h1 class="co-h1">Live Desk</h1>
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
        <h2 class="co-h2">Physical Waiting Room & Check-In Queue</h2>
        <div class="co-list">${todaysAppointments().map((a) => `
          <div class="co-item">
            <div class="co-between"><strong>${esc(a.patientName)}</strong><span class="co-pill ${a.mode==='In-Clinic'?'soft':'ok'}">${esc(a.mode)}</span></div>
            <div class="co-fine">${esc(fmtTime(a.time))} · ${esc(a.age)}y/${esc(a.gender)} · ${esc(a.chiefComplaint)}</div>
            <div class="co-row">
              ${a.checkedInStatus === 'waiting_room'
                ? `<span class="co-pill warn">Checked-In · Waiting Room (${esc(a.checkedInAt || '--')})</span><button class="co-btn sm" data-act="send-to-doctor" data-id="${esc(a.id)}">Send to Doctor</button>`
                : `<button class="co-btn sm secondary" data-act="final-checkin" data-id="${esc(a.id)}">Final Check-In (Ask to Wait)</button>`}
            </div>
          </div>`).join('')}</div>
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
        <header class="co-head"><img src="/assets/lavkare-logo.svg" alt="LavKare"><span>Doctor Coordinator · Phase 2</span></header>
        <div class="co-layout">
          <nav class="co-rail">
            ${navBtn('desk','Desk',icon('desk'))}
            ${navBtn('requests','Requests',icon('req'))}
            ${navBtn('slots','Slots',icon('slot'))}
          </nav>
          <main class="co-main">
            <section class="co-scroll">
              ${S.ui.tab === 'desk' ? liveDeskView() : S.ui.tab === 'requests' ? requestsView() : slotsView()}
            </section>
          </main>
        </div>
        <nav class="co-bottom">
          ${navBtn('desk','Desk',icon('desk'))}
          ${navBtn('requests','Requests',icon('req'))}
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
    if (act === 'share-slot-status') {
      const msg = `Dr. ${S.shared.doctorName} — ${bookedCount()}/${S.slotConfig.dailyMaxSlots} slots filled today, ${remainingSlots()} slots remaining for ${todayISO()}.`;
      if (navigator.share) navigator.share({ text: msg }).catch(() => {});
      if (navigator.clipboard) navigator.clipboard.writeText(msg).then(() => toast('Live slot status copied'));
      return;
    }
    if (act === 'final-checkin') {
      const a = S.shared.appointments.find((x) => x.id === id);
      if (!a) return;
      a.checkedInStatus = 'waiting_room';
      a.checkedInAt = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
      saveShared();
      toast('Checked in — Waiting for Doctor');
      render();
      return;
    }
    if (act === 'send-to-doctor' || act === 'send-next') {
      const waiting = todaysAppointments().filter((a) => a.checkedInStatus === 'waiting_room');
      const target = act === 'send-to-doctor' ? S.shared.appointments.find((x) => x.id === id) : waiting[0];
      if (!target) return toast('No waiting patient');
      target.checkedInStatus = 'sent_to_doctor';
      target.status = 'upcoming';
      S.shared.appointments = [target].concat(S.shared.appointments.filter((x) => x.id !== target.id));
      S.liveAlert = null;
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
