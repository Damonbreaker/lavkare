/**
 * LavKare Doctor — clinical workspace on live Cloud Run / Postgres.
 * Inventories may cache locally; appointments & payments are API-authoritative.
 */
(function () {
  'use strict';

  if (window.LavKareAPI && !LavKareAPI.requireRole('doctor')) return;

  const STORE_KEY = 'lavkare-doctor-phase1';
  const SHARED_KEY = 'lavkare-shared-clinic';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function uid(p) {
    return (p || 'id') + '-' + Math.random().toString(36).slice(2, 9);
  }
  function toNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }
  function todayISO() {
    const d = new Date();
    return d.toISOString().slice(0, 10);
  }
  function addDaysISO(n) {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function fmtDateLabel(iso) {
    const t = todayISO();
    const tm = addDaysISO(1);
    if (iso === t) return 'Today';
    if (iso === tm) return 'Tomorrow';
    const d = new Date(iso + 'T12:00:00');
    return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  }
  function fmtTime(t) {
    if (!t) return '';
    const [h, m] = t.split(':').map(Number);
    const ap = h >= 12 ? 'PM' : 'AM';
    const hh = ((h + 11) % 12) + 1;
    return `${hh}:${String(m).padStart(2, '0')} ${ap}`;
  }
  function initials(name) {
    return String(name || 'DR')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
  }

  let toastT;
  function toast(msg) {
    const el = $('#dkToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('show'), 2400);
  }

  /* —— Dose shorthand —— */
  const FREQ_CHIPS = ['1-0-1', '1-0-0', '0-0-1', '1-1-1', '0-1-0', '1/2-0-1/2', 'OD', 'BD', 'TDS', 'QID', 'HS', 'SOS', 'STAT'];
  const MEAL_CHIPS = [
    { c: 'BF', l: 'Before Food (AC)' },
    { c: 'AF', l: 'After Food (PC)' },
    { c: 'BB', l: 'Before Breakfast' },
    { c: 'AB', l: 'After Breakfast' },
    { c: 'Empty stomach', l: 'Empty stomach' },
    { c: 'HS', l: 'At Bedtime' },
  ];
  const DUR_CHIPS = ['3d', '5d', '7d', '1w', '2w', '1m'];
  const ADVICE_TAGS = ['Low Sugar Diet', 'Low Salt', 'Increase Hydration', '30-min Daily Walk', 'Avoid Oily/Spicy Food'];
  const FREQ_ALIAS = { OD: '1-0-0', QD: '1-0-0', BD: '1-0-1', BID: '1-0-1', TDS: '1-1-1', TID: '1-1-1', QID: '1-1-1-1', HS: '0-0-1' };

  function translateDose(freq, meal, dur, form) {
    const formWord = ({ Tab: 'tablet', Cap: 'capsule', Syp: 'spoonful', Inj: 'injection', Cream: 'application', Drops: 'drops' }[form] || 'dose');
    let f = String(freq || '').trim();
    const up = f.toUpperCase().replace(/\s+/g, '');
    if (FREQ_ALIAS[up]) f = FREQ_ALIAS[up];
    let when = '';
    if (up === 'SOS') when = `Take ${formWord} as needed (SOS)`;
    else if (up === 'STAT') when = `Take ${formWord} immediately (STAT)`;
    else if (f) {
      const parts = f.split('-');
      const labels = ['Morning', 'Afternoon', 'Night'];
      const bits = [];
      parts.forEach((p, i) => {
        if (!p || p === '0') return;
        bits.push(`${p} ${formWord}${p !== '1' && !String(p).includes('/') ? 's' : ''} in the ${labels[i] || 'day'}`);
      });
      when = bits.join(' & ') || f;
    }
    const mealMap = Object.fromEntries(MEAL_CHIPS.map((x) => [x.c, x.l]));
    const mealTxt = mealMap[meal] || meal || '';
    let durTxt = '';
    if (dur) {
      const m = String(dur).match(/^(\d+)\s*([dwm])$/i);
      if (m) {
        const u = { d: 'day', w: 'week', m: 'month' }[m[2].toLowerCase()];
        durTxt = `for ${m[1]} ${u}${Number(m[1]) > 1 ? 's' : ''}`;
      } else durTxt = `for ${dur}`;
    }
    return [when, mealTxt, durTxt].filter(Boolean).join(' • ');
  }

  /* —— Defaults —— */
  const DEFAULT_MEDS = [
    { brand: 'Dolo', generic: 'Paracetamol', strength: '500mg', form: 'Tab', defaultDose: '1-0-1' },
    { brand: 'Augmentin', generic: 'Amoxicillin + Clavulanate', strength: '625mg', form: 'Tab', defaultDose: '1-0-1' },
    { brand: 'Azithral', generic: 'Azithromycin', strength: '500mg', form: 'Tab', defaultDose: '1-0-0' },
    { brand: 'Pan', generic: 'Pantoprazole', strength: '40mg', form: 'Tab', defaultDose: '1-0-0' },
    { brand: 'Glycomet', generic: 'Metformin', strength: '500mg', form: 'Tab', defaultDose: '1-0-1' },
    { brand: 'Amlong', generic: 'Amlodipine', strength: '5mg', form: 'Tab', defaultDose: '1-0-0' },
    { brand: 'Okacet', generic: 'Cetirizine', strength: '10mg', form: 'Tab', defaultDose: '0-0-1' },
    { brand: 'Emeset', generic: 'Ondansetron', strength: '4mg', form: 'Tab', defaultDose: '1-0-1' },
    { brand: 'Voveran', generic: 'Diclofenac', strength: '50mg', form: 'Tab', defaultDose: '1-0-1' },
    { brand: 'Montair', generic: 'Montelukast', strength: '10mg', form: 'Tab', defaultDose: '0-0-1' },
    { brand: 'Xyzal', generic: 'Levocetirizine', strength: '5mg', form: 'Tab', defaultDose: '0-0-1' },
    { brand: 'Domstal', generic: 'Domperidone', strength: '10mg', form: 'Tab', defaultDose: '1-0-1' },
    { brand: 'Zanocin', generic: 'Ofloxacin', strength: '200mg', form: 'Tab', defaultDose: '1-0-1' },
    { brand: 'Shelcal', generic: 'Calcium + Vitamin D3', strength: '500mg', form: 'Tab', defaultDose: '1-0-0' },
    { brand: 'Zincovit', generic: 'Multivitamin', strength: '—', form: 'Syp', defaultDose: '1-0-1' },
  ].map((m) => ({ id: uid('med'), ...m }));

  const DEFAULT_TESTS = [
    { name: 'CBC', prep: 'No special preparation' },
    { name: 'HbA1c', prep: 'No fasting required' },
    { name: 'Lipid Profile', prep: '12-hour fasting required' },
    { name: 'TSH', prep: 'Morning sample preferred' },
    { name: 'LFT', prep: '8–10 hour fasting preferred' },
    { name: 'KFT', prep: 'No special preparation' },
    { name: 'Vitamin D3', prep: 'No special preparation' },
    { name: 'Fasting Blood Sugar', prep: '8–12 hour fasting required' },
    { name: 'Urine R/M', prep: 'Mid-stream sample' },
    { name: 'ECG', prep: 'Rest 5 minutes before test' },
  ].map((t) => ({ id: uid('test'), ...t }));

  function seedAppointments() {
    const t = todayISO();
    const tm = addDaysISO(1);
    const later = addDaysISO(3);
    const labs = (window.LavKareAI && window.LavKareAI.FALLBACK_LABS) || [
      { name: 'Hemoglobin', value: '10.8', unit: 'g/dL', flag: 'Low' },
      { name: 'HbA1c', value: '7.9', unit: '%', flag: 'High' },
      { name: 'TSH', value: '4.1', unit: 'mIU/L', flag: 'Normal' },
      { name: 'Vitamin D', value: '14', unit: 'ng/mL', flag: 'Low' },
    ];
    return [
      {
        id: 'apt-1',
        patientName: 'Priya Sharma',
        age: 34,
        gender: 'F',
        weight: 62,
        chiefComplaint: 'Fatigue, mild fever × 3 days',
        date: t,
        time: nextSlotMinutes(5),
        mode: 'Online Video',
        status: 'upcoming',
        meetLink: 'https://meet.google.com/abc-defg-hij',
        hasReports: true,
        labs: labs.map((l) => ({ ...l, checked: false })),
        reportNote: 'Hemoglobin 10.8 g/dL, HbA1c 7.9%, TSH 4.1, Vitamin D 14 ng/mL',
        paymentStatus: 'pending_verification',
        feeAmount: 500,
        utrNumber: '431982746102',
        paymentScreenshotUrl: '',
      },
      {
        id: 'apt-2',
        patientName: 'Rahul Verma',
        age: 45,
        gender: 'M',
        weight: 78,
        chiefComplaint: 'Hypertension follow-up',
        date: t,
        time: nextSlotMinutes(45),
        mode: 'Online Video',
        status: 'upcoming',
        meetLink: 'https://meet.google.com/xyz-uvwx-yz',
        hasReports: false,
        labs: [],
        reportNote: '',
        paymentStatus: 'verified',
        feeAmount: 500,
        utrNumber: '542781009221',
        paymentScreenshotUrl: '',
      },
      {
        id: 'apt-3',
        patientName: 'Ananya Gupta',
        age: 28,
        gender: 'F',
        weight: 55,
        chiefComplaint: 'Seasonal allergy, sneezing',
        date: t,
        time: '09:30',
        mode: 'In-Clinic',
        status: 'completed',
        meetLink: '',
        hasReports: false,
        labs: [],
        reportNote: '',
        paymentStatus: 'unpaid',
        feeAmount: 400,
        utrNumber: '',
        paymentScreenshotUrl: '',
      },
      {
        id: 'apt-4',
        patientName: 'Suresh Patel',
        age: 52,
        gender: 'M',
        weight: 81,
        chiefComplaint: 'Diabetes review + lipid panel',
        date: tm,
        time: '11:00',
        mode: 'Online Video',
        status: 'upcoming',
        meetLink: 'https://meet.google.com/pqr-stuv-wxy',
        hasReports: true,
        labs: [
          { name: 'Fasting Blood Sugar', value: '142', unit: 'mg/dL', flag: 'High', checked: false },
          { name: 'LDL', value: '158', unit: 'mg/dL', flag: 'High', checked: false },
        ],
        reportNote: 'FBS 142, LDL 158',
        paymentStatus: 'pending_verification',
        feeAmount: 500,
        utrNumber: '220981774203',
        paymentScreenshotUrl: '',
      },
      {
        id: 'apt-5',
        patientName: 'Meera Iyer',
        age: 39,
        gender: 'F',
        weight: 58,
        chiefComplaint: 'Thyroid symptoms, weight gain',
        date: later,
        time: '16:30',
        mode: 'In-Clinic',
        status: 'upcoming',
        meetLink: '',
        hasReports: true,
        labs: [{ name: 'TSH', value: '6.2', unit: 'mIU/L', flag: 'High', checked: false }],
        reportNote: 'TSH 6.2',
        paymentStatus: 'unpaid',
        feeAmount: 400,
        utrNumber: '',
        paymentScreenshotUrl: '',
      },
    ];
  }

  function nextSlotMinutes(minsAhead) {
    const d = new Date();
    d.setMinutes(d.getMinutes() + minsAhead);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function defaultState() {
    return {
      profile: {
        name: '',
        specialization: '',
        regNo: '',
        mobile: '',
        clinicName: '',
        clinicAddress: '',
        clinicTimings: '',
        googlePlaceId: '',
        googleMapsUri: '',
        googleProfileLinked: false,
        doctorId: '',
        doctorStatus: 'available',
        onlineFee: 500,
        inClinicFee: 400,
        clinicFee: 400,
        upiId: '',
        upiQrDataUrl: '',
        payoutMethod: 'upi',
        accountHolderName: '',
        bankAccountNumber: '',
        ifscCode: '',
        panNumber: '',
        payoutReady: false,
        feeReady: true,
        slotCapacity: 15,
        isSelfCoordinator: true,
        coordinatorUsername: '',
        qualification: '',
        registrationCouncil: '',
        defaultMeetUrl: '',
        verificationStatus: 'pending',
        username: '',
        hprId: '',
        abdmHprVerified: false,
        abdmHprVerifiedAt: null,
        photoDataUrl: '',
        letterhead: {
          logoDataUrl: '/assets/lavkare-logo.png',
          customImageDataUrl: '',
          headerBannerDataUrl: '',
          useCustom: false,
          topMarginPx: 24,
          bottomMarginPx: 48,
          headerTitle: '',
          credentials: '',
          addressBar: '',
          signatureDataUrl: '',
          signatureName: '',
        },
      },
      medicines: DEFAULT_MEDS,
      medicineSuggest: [],
      scheduleXWarn: '',
      smartAdvice: null,
      tests: DEFAULT_TESTS,
      appointments: [],
      prescriptions: [],
      linkedCoordinators: [],
      earnings: {
        pendingCount: 0,
        settledCount: 0,
        pendingNet: 0,
        settledNet: 0,
        items: [],
      },
      ui: {
        tab: 'home',
        profileSub: 'identity',
        meetCollapsed: false,
        consultTab: 'reports',
        consult: null,
        completedView: null,
        rejectModal: null,
        needsDoctorDeclaration: false,
        docDeclChecked: false,
        aiPanel: '',
      },
      draft: {
        medQuery: '',
        medStrength: '',
        medForm: 'Tab',
        doseFreq: '1-0-1',
        doseMeal: 'AF',
        doseDur: '5d',
        testQuery: '',
        adviceTags: [],
        adviceText: '',
        disposition: 'complete',
        referralName: '',
        referralNote: '',
        followUp: addDaysISO(7),
        customLab: '',
        showMedSuggest: false,
        showTestSuggest: false,
      },
    };
  }

  let S = defaultState();

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        profile: S.profile,
        medicines: S.medicines,
        tests: S.tests,
        appointments: S.appointments,
        prescriptions: S.prescriptions,
      }));
    } catch (_) {}
    syncSharedClinic();
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (d.profile) {
        S.profile = { ...S.profile, ...d.profile, letterhead: { ...S.profile.letterhead, ...(d.profile.letterhead || {}) } };
        // Migrate cached letterhead/logo paths to the new brand mark
        if (String(S.profile.letterhead.logoDataUrl || '').includes('lavkare-logo.svg')) {
          S.profile.letterhead.logoDataUrl = '/assets/lavkare-logo.png';
        }
      }
      if (Array.isArray(d.medicines) && d.medicines.length) S.medicines = d.medicines;
      if (Array.isArray(d.tests) && d.tests.length) S.tests = d.tests;
      if (Array.isArray(d.appointments) && d.appointments.length) S.appointments = d.appointments;
      if (Array.isArray(d.prescriptions)) S.prescriptions = d.prescriptions;
      S.appointments = S.appointments.map((a) => ({
        paymentStatus: 'unpaid',
        feeAmount: a.mode === 'Online Video' ? (S.profile.onlineFee || 500) : (S.profile.inClinicFee || 400),
        utrNumber: '',
        paymentScreenshotUrl: '',
        ...a,
      }));
      if (!S.profile.doctorStatus) S.profile.doctorStatus = 'available';
      if (!S.profile.slotCapacity) S.profile.slotCapacity = 15;
    } catch (_) {}
  }

  function syncSharedClinic(meta) {
    const payload = {
      doctorName: S.profile.name,
      doctorId: S.profile.doctorId,
      doctorStatus: S.profile.doctorStatus || 'available',
      slotCapacity: S.profile.slotCapacity || 15,
      consultationFees: {
        online: S.profile.onlineFee || 500,
        inClinic: S.profile.inClinicFee || 400,
      },
      upi: {
        id: S.profile.upiId || '',
        qrCodeDataUrl: S.profile.upiQrDataUrl || '',
      },
      appointments: S.appointments,
      updatedAt: Date.now(),
      notification: meta?.notification || null,
    };
    try {
      localStorage.setItem(SHARED_KEY, JSON.stringify(payload));
    } catch (_) {}
    window.dispatchEvent(new CustomEvent('lavkare:shared-clinic-updated', { detail: payload }));
    // Cloud sync when authenticated (localStorage remains offline cache)
    if (window.LavKareAPI && LavKareAPI.isLoggedIn()) {
      LavKareAPI.putClinicState(payload).catch(() => undefined);
    }
  }

  async function hydrateFromApi() {
    if (!window.LavKareAPI || !LavKareAPI.isLoggedIn()) return;
    try {
      const me = await LavKareAPI.me();
      const u = me.user || {};
      S.profile.name = u.name || S.profile.name;
      S.profile.doctorId = u.id || S.profile.doctorId;
      S.profile.username = u.username || S.profile.username;
      S.profile.specialization = u.specialization || S.profile.specialization;
      S.profile.qualification = u.qualification || S.profile.qualification;
      S.profile.regNo = u.registrationNumber || S.profile.regNo;
      S.profile.registrationCouncil = u.registrationCouncil || S.profile.registrationCouncil;
      S.profile.mobile = u.phone || S.profile.mobile;
      S.profile.onlineFee = u.onlineFee != null ? u.onlineFee : S.profile.onlineFee;
      S.profile.inClinicFee = u.inClinicFee != null ? u.inClinicFee : (u.clinicFee != null ? u.clinicFee : S.profile.inClinicFee);
      S.profile.clinicFee = S.profile.inClinicFee;
      S.profile.upiId = u.upiId || S.profile.upiId;
      S.profile.payoutMethod = u.payoutMethod || S.profile.payoutMethod || 'upi';
      S.profile.accountHolderName = u.accountHolderName != null ? u.accountHolderName : S.profile.accountHolderName;
      S.profile.bankAccountNumber = u.bankAccountNumber != null ? u.bankAccountNumber : S.profile.bankAccountNumber;
      S.profile.ifscCode = u.ifscCode != null ? u.ifscCode : S.profile.ifscCode;
      S.profile.panNumber = u.panNumber != null ? u.panNumber : S.profile.panNumber;
      S.profile.payoutReady = !!u.payoutReady;
      S.profile.feeReady = u.feeReady != null ? !!u.feeReady : Number(S.profile.onlineFee) > 0;
      S.profile.upiQrDataUrl = u.upiQrUrl || S.profile.upiQrDataUrl;
      S.profile.defaultMeetUrl = u.defaultMeetUrl || S.profile.defaultMeetUrl;
      S.profile.clinicName = u.clinicName || S.profile.clinicName;
      S.profile.clinicAddress = u.clinicAddress || S.profile.clinicAddress;
      S.profile.clinicTimings = u.clinicTimings || S.profile.clinicTimings || '';
      S.profile.googlePlaceId = u.googlePlaceId || S.profile.googlePlaceId || '';
      S.profile.googleMapsUri = u.googleMapsUri || S.profile.googleMapsUri || '';
      S.profile.googleProfileLinked = !!u.googleProfileLinked;
      S.profile.clinicMapsUrl = u.clinicMapsUrl || S.profile.clinicMapsUrl || '';
      S.profile.clinicLat = u.clinicLat != null ? u.clinicLat : S.profile.clinicLat;
      S.profile.clinicLng = u.clinicLng != null ? u.clinicLng : S.profile.clinicLng;
      S.profile.isSelfCoordinator = u.isSelfCoordinator !== false;
      S.profile.verificationStatus = u.verificationStatus || S.profile.verificationStatus;
      S.profile.hprId = u.hprId || S.profile.hprId || '';
      S.profile.abdmHprVerified = !!u.abdmHprVerified;
      S.profile.abdmHprVerifiedAt = u.abdmHprVerifiedAt || null;
      if (u.letterhead && typeof u.letterhead === 'object') {
        S.profile.letterhead = { ...S.profile.letterhead, ...u.letterhead };
      }
      if (!S.profile.letterhead.headerTitle) S.profile.letterhead.headerTitle = u.clinicName || S.profile.clinicName || '';
      if (!S.profile.letterhead.credentials) {
        S.profile.letterhead.credentials = [u.qualification, u.specialization].filter(Boolean).join(' · ');
      }
      if (!S.profile.letterhead.signatureName) S.profile.letterhead.signatureName = u.name || '';
      S.linkedCoordinators = me.coordinators || [];
      S.ui.needsDoctorDeclaration = !!me.needsDoctorDeclaration;

      const ap = await LavKareAPI.listAppointments();
      if (ap && Array.isArray(ap.appointments)) S.appointments = ap.appointments;

      try {
        const inv = await LavKareAPI.listMyMedicines();
        if (inv.medicines && inv.medicines.length) {
          S.medicines = inv.medicines.map((m) => ({
            id: m.id,
            brand: m.brandName,
            brandName: m.brandName,
            generic: m.genericName,
            genericName: m.genericName,
            strength: m.strength,
            form: m.form,
            defaultDose: m.defaultDosage,
            defaultDosage: m.defaultDosage,
            defaultTiming: m.defaultTiming,
            usageCount: m.usageCount,
          }));
        }
      } catch (_) {}

      const earnings = await LavKareAPI.doctorEarnings().catch(() => null);
      if (earnings) S.earnings = earnings;

      const state = await LavKareAPI.getClinicState().catch(() => null);
      if (state) {
        if (state.doctorStatus) S.profile.doctorStatus = state.doctorStatus;
        if (state.slotCapacity) S.profile.slotCapacity = state.slotCapacity;
        try { localStorage.setItem(SHARED_KEY, JSON.stringify(state)); } catch (_) {}
      }
    } catch (err) {
      console.warn('hydrateFromApi', err);
      if (err.status === 401) {
        LavKareAPI.clearSession();
        location.replace('/login/?role=doctor');
      }
    }
  }

  async function persistDoctorProfile() {
    if (!window.LavKareAPI || !LavKareAPI.isLoggedIn()) return;
    try {
      await LavKareAPI.updateMe({
        name: S.profile.name,
        phone: S.profile.mobile,
        specialization: S.profile.specialization,
        qualification: S.profile.qualification,
        registrationNumber: S.profile.regNo,
        registrationCouncil: S.profile.registrationCouncil,
        hprId: S.profile.hprId,
        upiId: S.profile.upiId,
        upiQrUrl: S.profile.upiQrDataUrl,
        onlineFee: toNum(S.profile.onlineFee, 500),
        inClinicFee: toNum(S.profile.inClinicFee, 400),
        clinicFee: toNum(S.profile.inClinicFee, 400),
        payoutMethod: S.profile.payoutMethod === 'bank' ? 'bank' : 'upi',
        accountHolderName: S.profile.accountHolderName || '',
        bankAccountNumber: S.profile.bankAccountNumber || '',
        ifscCode: S.profile.ifscCode || '',
        panNumber: S.profile.panNumber || '',
        defaultMeetUrl: S.profile.defaultMeetUrl,
        clinicName: S.profile.clinicName || '',
        clinicAddress: S.profile.clinicAddress || '',
        clinicTimings: S.profile.clinicTimings || '',
        googlePlaceId: S.profile.googlePlaceId || '',
        googleMapsUri: S.profile.googleMapsUri || S.profile.clinicMapsUrl || '',
        clinicMapsUrl: S.profile.clinicMapsUrl || S.profile.googleMapsUri || '',
        googleProfileLinked: !!S.profile.googleProfileLinked,
        clinicMapsUrl: S.profile.clinicMapsUrl || '',
        clinicLat: S.profile.clinicLat || '',
        clinicLng: S.profile.clinicLng || '',
        isSelfCoordinator: !!S.profile.isSelfCoordinator,
        username: S.profile.username,
        letterhead: {
          ...S.profile.letterhead,
          useCustom: !!(S.profile.letterhead.customImageDataUrl || S.profile.letterhead.headerBannerDataUrl),
          topMarginPx: toNum(S.profile.letterhead.topMarginPx, 24),
          bottomMarginPx: toNum(S.profile.letterhead.bottomMarginPx, 48),
        },
      });
      await LavKareAPI.putClinicState({
        doctorName: S.profile.name,
        doctorId: S.profile.doctorId,
        doctorStatus: S.profile.doctorStatus || 'available',
        slotCapacity: toNum(S.profile.slotCapacity, 15),
        consultationFees: { online: toNum(S.profile.onlineFee, 500), inClinic: toNum(S.profile.inClinicFee, 400) },
        upi: { id: S.profile.upiId || '', qrCodeDataUrl: S.profile.upiQrDataUrl || '' },
        clinic: {
          name: S.profile.clinicName || '',
          address: S.profile.clinicAddress || '',
          mapsUrl: S.profile.clinicMapsUrl || '',
          lat: S.profile.clinicLat || null,
          lng: S.profile.clinicLng || null,
        },
      });
    } catch (err) {
      toast(err.message || 'Cloud save failed');
    }
  }
  function updateDoctorStatus(status, meta) {
    S.profile.doctorStatus = status;
    syncSharedClinic(meta);
  }

  function paymentBadgeHTML(a, compact) {
    const amt = Number(a.feeAmount || 0);
    if (a.paymentStatus === 'verified') return `<span class="dk-badge ok">Paid · ₹${amt}</span>`;
    if (a.paymentStatus === 'verified_refund_due') return `<span class="dk-badge warn">Refund due · ₹${amt}</span>`;
    if (a.paymentStatus === 'under_verification' || a.paymentStatus === 'pending_verification') {
      const proof = a.paymentScreenshotUrl ? `<button class="dk-btn sm secondary" data-act="view-proof" data-id="${esc(a.id)}">View Proof</button>` : '';
      return `<div class="dk-pay-inline"><span class="dk-badge warn">Under verification · ₹${amt} · UTR ${esc(a.utrNumber || 'NA')}</span>${compact ? '' : proof}</div>`;
    }
    if (a.paymentStatus === 'rejected_unpaid') return `<span class="dk-badge bad">Payment not received · ₹${amt}</span>`;
    return `<span class="dk-badge bad">Unpaid · ₹${amt}</span>`;
  }

  function paymentDecisionHTML(a) {
    if (a.paymentStatus !== 'under_verification' && a.paymentStatus !== 'pending_verification' && a.status !== 'under_verification') {
      return '';
    }
    return `<div class="dk-row" style="flex-wrap:wrap;gap:8px;margin-top:8px">
      <button class="dk-btn sm" data-act="pay-accept" data-id="${esc(a.id)}">Accept Appointment</button>
      <button class="dk-btn sm secondary" data-act="pay-reject-refund" data-id="${esc(a.id)}">Payment Received – Reject</button>
      <button class="dk-btn sm secondary" data-act="pay-reject-unpaid" data-id="${esc(a.id)}">Reject: Payment Not Received</button>
    </div>`;
  }

  function deskControlsHTML(a) {
    if (!S.profile.isSelfCoordinator) return '';
    const checked = a.status === 'checked_in' || a.checkedInStatus === 'waiting_room';
    const meetBtn = a.paymentStatus === 'verified' && !a.meetReleasedAt
      ? `<button class="dk-btn sm" data-act="release-meet" data-id="${esc(a.id)}">Share Meet Link</button>`
      : (a.meetReleasedAt ? `<span class="dk-badge ok">Meet shared</span>` : '');
    return `<div class="dk-row" style="flex-wrap:wrap;gap:8px;margin-top:8px">
      ${checked ? `<span class="dk-badge ok">Checked in${a.checkedInAt ? ' · ' + esc(String(a.checkedInAt).slice(11, 16) || a.checkedInAt) : ''}</span>` : ''}
      <button class="dk-btn sm secondary" data-act="delay" data-id="${esc(a.id)}" data-m="10">+10m delay</button>
      <button class="dk-btn sm secondary" data-act="delay" data-id="${esc(a.id)}" data-m="20">+20m</button>
      ${meetBtn}
    </div>`;
  }

  /* —— Icons (inline SVG) —— */
  function ic(name, size) {
    const s = size || 22;
    const icons = {
      home: `<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5z"/>`,
      cal: `<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>`,
      user: `<circle cx="12" cy="8" r="3.5"/><path d="M5 19c1.5-3.5 4-5 7-5s5.5 1.5 7 5"/>`,
      video: `<rect x="2" y="6" width="13" height="12" rx="2"/><path d="m15 10 5-3v10l-5-3"/>`,
      mic: `<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>`,
      micOff: `<path d="m4 4 16 16"/><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 10.5 6M12 18v3"/>`,
      cam: `<path d="M2 8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8z"/><circle cx="9" cy="12" r="2.5"/><path d="m14 10 4-2v8l-4-2"/>`,
      external: `<path d="M14 4h6v6M10 14 20 4M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>`,
      copy: `<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 0 1 2-2h10"/>`,
      share: `<circle cx="6" cy="12" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="18" cy="18" r="2"/><path d="m8 11 8-4M8 13l8 4"/>`,
      chev: `<path d="m9 6 6 6-6 6"/>`,
      back: `<path d="M15 6 9 12l6 6"/>`,
      plus: `<path d="M12 5v14M5 12h14"/>`,
      trash: `<path d="M4 7h16M9 7V5h6v2M7 7l1 12h8l1-12"/>`,
      check: `<path d="m5 12 5 5L20 7"/>`,
      collapse: `<path d="m6 14 6-6 6 6"/>`,
      expand: `<path d="m6 10 6 6 6-6"/>`,
      file: `<path d="M6 3h8l4 4v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5"/>`,
      rupee: `<path d="M6 5h12M6 9h12M8 5c0 2.5 2 4 4.8 4H6l8 10"/>`,
    };
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || ''}</svg>`;
  }

  function countdownTo(date, time) {
    const target = new Date(`${date}T${time}:00`);
    const diff = target - Date.now();
    if (diff <= 0) return 'Starting now';
    const m = Math.floor(diff / 60000);
    if (m < 60) return `Starting in ${m} min${m === 1 ? '' : 's'}`;
    const h = Math.floor(m / 60);
    return `In ${h}h ${m % 60}m`;
  }

  function isActiveStatus(s) {
    return ['upcoming', 'confirmed', 'checked_in', 'in_consult', 'under_verification', 'pending_payment'].includes(s);
  }

  function nextUpcoming() {
    const t = todayISO();
    return S.appointments
      .filter((a) => isActiveStatus(a.status) && a.date >= t)
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0] || null;
  }

  function todayStats() {
    const t = todayISO();
    const today = S.appointments.filter((a) => a.date === t);
    return {
      upcoming: today.filter((a) => isActiveStatus(a.status)).length,
      completed: today.filter((a) => a.status === 'completed').length,
      next: nextUpcoming(),
    };
  }

  /* —— Compliance footer —— */
  function complianceHTML() {
    if (window.LavKareLegal) return LavKareLegal.footerHTML('dk-compliance');
    return `<footer class="dk-compliance">LavKare · Udyam UDYAM-UP-29-0271619 · <a href="/contact.html">Grievance</a></footer>`;
  }

  function declarationModalHTML() {
    if (!S.ui.needsDoctorDeclaration) return '';
    return `<div class="dk-modal-backdrop" style="position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:80;display:flex;align-items:flex-end;justify-content:center;padding:16px">
      <div class="dk-card" style="max-width:520px;width:100%;max-height:90vh;overflow:auto">
        <p class="dk-eyebrow">Mandatory clickwrap</p>
        <h2 class="dk-h2" style="margin:0 0 8px">Doctor Declaration &amp; Indemnity</h2>
        <p class="dk-fine">You must accept before using clinical / prescription features. Unchecked by default. Records IP, device, timestamp, and policy version ${esc((window.LavKareLegal && LavKareLegal.ENTITY.policyVersion) || '2026-04-01')}.</p>
        <ul class="dk-fine" style="padding-left:18px;line-height:1.45">
          <li>My NMC/State registration details are true (NMC Act 2019; false registration may attract BNS 2023 liability).</li>
          <li>I will follow Telemedicine Practice Guidelines (2020) and will not prescribe Schedule X / narcotics via teleconsult.</li>
          <li>Clinical liability is mine; LavKare is an IT Act s.79 intermediary for the software.</li>
        </ul>
        <p class="dk-fine">Full text: <a href="/terms.html" target="_blank">Terms — Doctor Declaration</a></p>
        <label class="dk-fine" style="display:flex;gap:10px;align-items:flex-start;margin:12px 0">
          <input type="checkbox" id="dkDocDecl" style="width:20px;height:20px;margin-top:2px" ${S.ui.docDeclChecked ? 'checked' : ''}>
          <span>I have read and agree to the Doctor Declaration &amp; Indemnity and LavKare Terms (policy ${esc((window.LavKareLegal && LavKareLegal.ENTITY.policyVersion) || '2026-04-01')}).</span>
        </label>
        <button class="dk-btn" data-act="accept-doc-decl" ${S.ui.docDeclChecked ? '' : 'disabled'}>Accept &amp; continue</button>
      </div>
    </div>`;
  }

  function waForPatient(a, kind) {
    if (!window.LavKareLegal) return '';
    const phone = a.patientPhone || a.phone || '';
    if (!phone) return '';
    let text = '';
    if (kind === 'confirm') {
      text = `LavKare: Your appointment ${a.bookingRef || ''} with ${S.profile.name} is CONFIRMED for ${a.date} ${fmtTime(a.time)}. Please open the patient app for check-in.`;
    } else if (kind === 'meet') {
      const join = a.joinPath ? ` https://lavkare.in${a.joinPath}` : ' in the LavKare patient app';
      text = `LavKare: Your consultation link for ${fmtTime(a.time)} (${a.bookingRef || ''}) is ready:${join}`;
    } else if (kind === 'checkin') {
      text = `LavKare reminder: Please Check In in the app (opens 15 min before ${fmtTime(a.time)}). Ref ${a.bookingRef || ''}.`;
    }
    return LavKareLegal.waButton(phone, text, 'WhatsApp', 'dk-btn sm secondary');
  }

  /* —— Views —— */
  function payoutSetupMissing() {
    const p = S.profile;
    const feeMissing = !(Number(p.onlineFee) > 0);
    const method = p.payoutMethod === 'bank' ? 'bank' : 'upi';
    const payoutMissing = method === 'bank'
      ? !(p.accountHolderName && p.bankAccountNumber && p.ifscCode)
      : !(p.upiId && String(p.upiId).includes('@'));
    return { feeMissing, payoutMissing, method };
  }

  function setupWarningHTML() {
    const { feeMissing, payoutMissing } = payoutSetupMissing();
    if (!feeMissing && !payoutMissing) return '';
    const bits = [];
    if (feeMissing) bits.push('OPD / online consultation fee');
    if (payoutMissing) bits.push('Bank / UPI payout destination');
    return `
      <div class="dk-card" style="border-color:rgba(180,83,9,.4);background:rgba(180,83,9,.1);margin-top:12px">
        <strong>Action needed before earnings can be paid out</strong>
        <p class="dk-fine" style="margin:6px 0 10px">Missing: ${esc(bits.join(' · '))}. Patients cannot book until your online fee is set; settlements need your payout account.</p>
        <button class="dk-btn sm" data-act="tab" data-v="profile">Complete fee &amp; payout settings</button>
      </div>`;
  }

  function inr(n) {
    return `₹${Number(n || 0).toLocaleString('en-IN')}`;
  }

  function payoutStatusLabel(status) {
    const s = String(status || '').toLowerCase();
    if (s === 'paid' || s === 'settled') return 'Settled';
    if (s === 'processing') return 'Processing';
    if (s === 'refunded') return 'Refunded';
    if (s === 'not_applicable') return 'N/A';
    return 'Pending';
  }

  function earningsCardHTML(compact) {
    const e = S.earnings || {};
    const pending = Number(e.pendingNet || 0);
    const settled = Number(e.settledNet || 0);
    const total = Number(e.totalEarned != null ? e.totalEarned : pending + settled);
    const recent = compact ? (e.items || []).slice(0, 4) : (e.items || []);
    return `
      <div class="dk-card" style="margin-top:14px">
        <div class="dk-between"><strong>Earnings &amp; Payouts</strong>
          ${compact ? `<button class="dk-btn sm secondary" data-act="tab" data-v="earnings">Full ledger</button>` : `<span class="dk-fine">Cashfree · platform fee snapshotted</span>`}
        </div>
        <div class="dk-strip" style="margin-top:10px">
          <div class="dk-stat"><b>${esc(inr(total))}</b><span>Total earned</span></div>
          <div class="dk-stat"><b>${esc(inr(pending))}</b><span>Pending (${esc(e.pendingCount || 0)})</span></div>
          <div class="dk-stat"><b>${esc(inr(settled))}</b><span>Settled (${esc(e.settledCount || 0)})</span></div>
        </div>
        <p class="dk-fine" style="margin:10px 0 0">LavKare settles manually to your saved UPI/bank. Each row keeps the platform fee % locked at payment time.</p>
        ${recent.length ? `<div style="margin-top:10px;overflow-x:auto">
          <table class="dk-fine" style="width:100%;border-collapse:collapse;font-size:12px">
            <thead><tr style="text-align:left;border-bottom:1px solid rgba(15,23,42,.12)">
              <th style="padding:6px 4px">Date</th><th style="padding:6px 4px">Patient</th>
              <th style="padding:6px 4px">Gross</th><th style="padding:6px 4px">Platform</th>
              <th style="padding:6px 4px">Net</th><th style="padding:6px 4px">Status</th>
            </tr></thead>
            <tbody>${recent.map((it) => `
              <tr style="border-top:1px solid rgba(15,23,42,.06)">
                <td style="padding:6px 4px;white-space:nowrap">${esc(it.date || '—')}</td>
                <td style="padding:6px 4px">${esc(it.patientName || 'Patient')}</td>
                <td style="padding:6px 4px">${esc(inr(it.grossAmount))}</td>
                <td style="padding:6px 4px">${esc(inr(it.platformFee))} <span class="dk-muted">(${esc(it.platformFeePercent != null ? it.platformFeePercent : 15)}%)</span></td>
                <td style="padding:6px 4px"><strong>${esc(inr(it.doctorNetAmount))}</strong></td>
                <td style="padding:6px 4px">${esc(payoutStatusLabel(it.payoutStatus || it.status))}
                  ${it.payoutUtr ? `<div class="dk-muted">UTR ${esc(it.payoutUtr)}</div>` : ''}
                </td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>` : `<p class="dk-fine" style="margin:10px 0 0">No paid consultations yet.</p>`}
      </div>`;
  }

  function renderEarnings() {
    return `
      <p class="dk-eyebrow">Payout ledger</p>
      <h1 class="dk-h1">My Earnings</h1>
      ${setupWarningHTML()}
      ${earningsCardHTML(false)}
      ${complianceHTML()}`;
  }

  function renderHome() {
    const st = todayStats();
    const next = st.next;
    return `
      <p class="dk-eyebrow">Today's clinic</p>
      <h1 class="dk-h1">Consultation Queue</h1>
      ${S.profile.verificationStatus && S.profile.verificationStatus !== 'approved' ? `
      <div class="dk-card" style="border-color:rgba(180,83,9,.35);background:rgba(180,83,9,.08)">
        <strong>Registration ${esc(S.profile.verificationStatus)}</strong>
        <p class="dk-fine" style="margin:6px 0 0">A coordinator must approve your NMC/State registration before prescriptions and clinical AI unlock. You can still set UPI fees and profile details.</p>
      </div>` : ''}
      ${setupWarningHTML()}
      ${earningsCardHTML(true)}
      <div class="dk-strip" style="margin-top:14px">
        <div class="dk-stat"><b>${st.upcoming}</b><span>Upcoming</span></div>
        <div class="dk-stat"><b>${st.completed}</b><span>Completed</span></div>
        <div class="dk-stat"><b>${next ? countdownTo(next.date, next.time).replace(/^Starting in /i, '').replace(/^In /i, '') : '—'}</b><span>Next</span></div>
      </div>
      ${next ? `
      <div class="dk-hero dk-stack">
        <div class="dk-between">
          <span class="dk-eyebrow">Next Appointment</span>
          <span class="dk-badge light">${esc(countdownTo(next.date, next.time))}</span>
        </div>
        <div>
          <div style="font-size:22px;font-weight:800;letter-spacing:-.02em">${esc(next.patientName)}</div>
          <div class="dk-fine" style="margin-top:4px">${esc(next.age)}y · ${esc(next.gender)} · ${esc(next.weight)} kg · ${esc(fmtTime(next.time))} · ${esc(next.mode)}</div>
        </div>
        <div class="dk-fine"><strong style="color:#fff">Chief complaint:</strong> ${esc(next.chiefComplaint)}</div>
        <div class="dk-row" style="flex-wrap:wrap">
          ${next.hasReports ? `<span class="dk-badge light">${ic('file', 14)} Reports uploaded</span>` : ''}
          <span class="dk-badge light">${esc(next.mode)}</span>
        </div>
        <div class="dk-row" style="flex-wrap:wrap;align-items:center;justify-content:space-between">
          ${paymentBadgeHTML(next, false)}
        </div>
        ${paymentDecisionHTML(next)}
        ${deskControlsHTML(next)}
        <button class="dk-btn" data-act="start-consult" data-id="${esc(next.id)}">${ic('video', 18)} Join &amp; Start Consultation</button>
      </div>` : `<div class="dk-card"><p class="dk-muted" style="margin:0">No upcoming consultations. Enjoy the break.</p></div>`}
      ${S.appointments.some((a) => a.paymentStatus === 'under_verification' || a.status === 'under_verification') ? `
      <h2 class="dk-h2" style="margin-top:22px">Under verification</h2>
      <div class="dk-list">${S.appointments.filter((a) => a.paymentStatus === 'under_verification' || a.status === 'under_verification').map((a) => `
        <div class="dk-appt">
          <div class="dk-between"><strong>${esc(a.patientName)}</strong>${paymentBadgeHTML(a, true)}</div>
          <div class="dk-fine">${esc(a.date)} · ${esc(fmtTime(a.time))} · UTR ${esc(a.utrNumber || '—')} · Ref ${esc(a.bookingRef || '')}</div>
          ${a.paymentScreenshotUrl ? `<button class="dk-btn sm secondary" data-act="view-proof" data-id="${esc(a.id)}">View screenshot</button>` : '<span class="dk-fine">No screenshot (optional)</span>'}
          ${paymentDecisionHTML(a)}
          <div class="dk-row" style="flex-wrap:wrap;gap:8px;margin-top:8px">${waForPatient(a, 'confirm')}</div>
        </div>`).join('')}</div>` : ''}
      <h2 class="dk-h2" style="margin-top:22px">Today's list</h2>
      <div class="dk-list">${renderApptList(S.appointments.filter((a) => a.date === todayISO()).sort((a, b) => a.time.localeCompare(b.time)))}</div>
      ${complianceHTML()}`;
  }

  function renderApptList(list) {
    if (!list.length) return `<div class="dk-card dk-muted">No appointments here.</div>`;
    return list
      .map((a) => `
      <div class="dk-appt">
        <div class="dk-between">
          <strong style="font-size:16px">${esc(a.patientName)}</strong>
          <span class="dk-badge ${a.status === 'completed' ? 'ok' : a.status === 'upcoming' ? '' : 'warn'}">${esc(a.status)}</span>
        </div>
        <div class="dk-fine">${esc(a.age)}y · ${esc(a.gender)} · ${esc(a.weight)} kg · ${esc(fmtTime(a.time))} · ${esc(a.mode)}</div>
        <div class="dk-small">${esc(a.chiefComplaint)}</div>
        ${a.hasReports ? `<span class="dk-badge">${ic('file', 12)} Reports</span>` : ''}
        <div class="dk-row dk-pay-row">
          ${paymentBadgeHTML(a, false)}
        </div>
        ${paymentDecisionHTML(a)}
        ${deskControlsHTML(a)}
        ${a.rescheduleStatus === 'pending' ? `
        <div class="dk-card" style="margin-top:8px;padding:10px">
          <div class="dk-fine"><strong>Reschedule request</strong> → ${esc(a.requestedDate || '')} ${esc(fmtTime(a.requestedTime || ''))}
            · window ${esc(a.rescheduleWindow === 'gte_6h' ? '≥6h (refund if rejected)' : '2–6h (non-refundable if rejected)')}</div>
          <div class="dk-row" style="margin-top:8px;gap:8px">
            <button class="dk-btn sm" data-act="reschedule-approve" data-id="${esc(a.id)}">Approve</button>
            <button class="dk-btn sm secondary" data-act="reschedule-reject" data-id="${esc(a.id)}">Reject</button>
          </div>
        </div>` : ''}
        <div class="dk-row" style="flex-wrap:wrap;gap:8px;margin-top:8px">
          ${waForPatient(a, a.meetReleasedAt ? 'meet' : 'checkin')}
        </div>
        <button class="dk-btn sm secondary" data-act="open-consult" data-id="${esc(a.id)}">Open Consultation</button>
      </div>`)
      .join('');
  }

  function renderSchedule() {
    const upcoming = S.appointments
      .filter((a) => a.status !== 'cancelled')
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const groups = { Today: [], Tomorrow: [], Upcoming: [] };
    for (const a of upcoming) {
      const label = fmtDateLabel(a.date);
      if (label === 'Today') groups.Today.push(a);
      else if (label === 'Tomorrow') groups.Tomorrow.push(a);
      else groups.Upcoming.push(a);
    }
    let html = `<p class="dk-eyebrow">Calendar</p><h1 class="dk-h1">Future Appointments</h1>`;
    for (const [label, items] of Object.entries(groups)) {
      if (!items.length) continue;
      html += `<div class="dk-group-label">${label}</div><div class="dk-list">${renderApptList(items)}</div>`;
    }
    html += complianceHTML();
    return html;
  }

  function renderProfile() {
    const p = S.profile;
    const lh = p.letterhead;
    const sub = S.ui.profileSub;
    return `
      <p class="dk-eyebrow">Clinical setup</p>
      <h1 class="dk-h1">Doctor Profile</h1>
      ${setupWarningHTML()}
      <div class="dk-card dk-stack" style="margin-top:12px">
        <h2 class="dk-h2" style="margin:0">OPD Consultation Fees</h2>
        <p class="dk-fine" style="margin:0">Online fee is required before patients can book. Clinic fee is optional for in-person visits.</p>
        <div class="dk-grid2">
          <div class="dk-field"><label>Online OPD Fee (₹) *</label><input type="number" min="1" required data-field="profile.onlineFee" value="${esc(p.onlineFee)}"></div>
          <div class="dk-field"><label>Clinic Fee (₹, optional)</label><input type="number" min="0" data-field="profile.inClinicFee" value="${esc(p.inClinicFee)}"></div>
          <div class="dk-field"><label>Daily Slot Capacity</label><input type="number" min="1" data-field="profile.slotCapacity" value="${esc(p.slotCapacity || 15)}"></div>
          <div class="dk-field" style="grid-column:1/-1"><label>Default Google Meet URL</label><input data-field="profile.defaultMeetUrl" value="${esc(p.defaultMeetUrl || '')}" placeholder="https://meet.google.com/..."></div>
        </div>
      </div>
      <div class="dk-card dk-stack">
        <h2 class="dk-h2" style="margin:0">Payout Destination (Bank / UPI)</h2>
        <p class="dk-fine" style="margin:0">Where LavKare sends your consultation share after the platform fee. Bank account digits are masked in public APIs.</p>
        <div class="dk-row" style="gap:16px;flex-wrap:wrap">
          <label class="dk-fine"><input type="radio" name="payoutMethod" data-act="payout-method" data-v="upi" ${p.payoutMethod !== 'bank' ? 'checked' : ''}> UPI</label>
          <label class="dk-fine"><input type="radio" name="payoutMethod" data-act="payout-method" data-v="bank" ${p.payoutMethod === 'bank' ? 'checked' : ''}> Bank transfer</label>
        </div>
        ${p.payoutMethod === 'bank' ? `
        <div class="dk-grid2">
          <div class="dk-field" style="grid-column:1/-1"><label>Account holder name *</label><input data-field="profile.accountHolderName" value="${esc(p.accountHolderName || '')}" placeholder="As per bank records"></div>
          <div class="dk-field"><label>Account number *</label><input data-field="profile.bankAccountNumber" value="${esc(p.bankAccountNumber || '')}" inputmode="numeric" autocomplete="off"></div>
          <div class="dk-field"><label>IFSC *</label><input data-field="profile.ifscCode" value="${esc(p.ifscCode || '')}" placeholder="HDFC0001234" style="text-transform:uppercase"></div>
          <div class="dk-field"><label>PAN (optional)</label><input data-field="profile.panNumber" value="${esc(p.panNumber || '')}" placeholder="ABCDE1234F" style="text-transform:uppercase"></div>
        </div>` : `
        <div class="dk-grid2">
          <div class="dk-field"><label>UPI ID *</label><input data-field="profile.upiId" value="${esc(p.upiId || '')}" placeholder="drsharma@okaxis"></div>
          <div class="dk-field"><label>Account holder / display name</label><input data-field="profile.accountHolderName" value="${esc(p.accountHolderName || '')}" placeholder="${esc(p.name || 'Doctor')}"></div>
          <div class="dk-field"><label>PAN (optional)</label><input data-field="profile.panNumber" value="${esc(p.panNumber || '')}" placeholder="ABCDE1234F" style="text-transform:uppercase"></div>
        </div>
        <div class="dk-row" style="flex-wrap:wrap;align-items:flex-start">
          <label class="dk-btn sm secondary">Upload UPI QR<input type="file" accept="image/*" data-act="upload-upi-qr" hidden></label>
          ${p.upiQrDataUrl ? `<img class="dk-upi-preview" src="${esc(p.upiQrDataUrl)}" alt="UPI QR Preview">` : `<div class="dk-fine">No QR uploaded</div>`}
        </div>`}
        <div class="dk-row" style="justify-content:space-between;align-items:center">
          <span class="dk-badge">${ic('rupee', 14)} Verification: ${esc(p.verificationStatus || 'pending')}</span>
          <button class="dk-btn sm secondary" data-act="save-profile">Save Fee &amp; Payout</button>
        </div>
      </div>
      <div class="dk-card dk-stack">
        <h2 class="dk-h2" style="margin:0">Coordinator</h2>
        <p class="dk-fine" style="margin:0">Self-coordinator keeps check-in, delay, and Meet-release on your dashboard. Or link a coordinator by @username.</p>
        <div class="dk-row" style="gap:16px;flex-wrap:wrap">
          <label class="dk-fine"><input type="radio" name="coordMode" data-act="coord-self" ${p.isSelfCoordinator ? 'checked' : ''}> I am my own coordinator</label>
          <label class="dk-fine"><input type="radio" name="coordMode" data-act="coord-assign" ${!p.isSelfCoordinator ? 'checked' : ''}> Assign a coordinator</label>
        </div>
        ${!p.isSelfCoordinator ? `
        <div class="dk-field"><label>Coordinator @username</label>
          <div class="dk-row">
            <input id="dkCoordUser" placeholder="riya.co" value="${esc(p.coordinatorUsername || '')}" style="flex:1">
            <button class="dk-btn sm" data-act="link-coord">Link &amp; approve</button>
          </div>
        </div>` : `<span class="dk-badge ok">Self-coordinator desk active on Home</span>`}
        ${(S.linkedCoordinators || []).map((l) => `<div class="dk-fine">Linked: @${esc(l.coordinator?.username || '')} · ${esc(l.coordinator?.name || '')}</div>`).join('')}
      </div>
      <div class="dk-subtabs" style="margin-top:14px">
        <button data-act="profile-sub" data-v="identity" aria-pressed="${sub === 'identity'}">Identity</button>
        <button data-act="profile-sub" data-v="letterhead" aria-pressed="${sub === 'letterhead'}">Letterhead</button>
        <button data-act="profile-sub" data-v="meds" aria-pressed="${sub === 'meds'}">Medicines</button>
        <button data-act="profile-sub" data-v="tests" aria-pressed="${sub === 'tests'}">Tests</button>
      </div>
      ${sub === 'identity' ? `
      <div class="dk-card dk-stack">
        <div class="dk-row">
          <div class="dk-avatar">${p.photoDataUrl ? `<img src="${esc(p.photoDataUrl)}" alt="">` : esc(initials(p.name))}</div>
          <div class="dk-stack" style="gap:6px;flex:1">
            <strong style="font-size:18px">${esc(p.name)}</strong>
            <span class="dk-muted dk-small">${esc(p.specialization)}</span>
            <span class="dk-badge ${p.doctorStatus === 'in_consultation' ? 'warn' : p.doctorStatus === 'away' ? 'bad' : 'ok'}">${esc(p.doctorStatus || 'available')}</span>
            <label class="dk-btn sm secondary" style="width:auto;display:inline-flex">Upload photo
              <input type="file" accept="image/*" data-act="upload-photo" hidden>
            </label>
          </div>
        </div>
        <div class="dk-idchip">${esc(p.doctorId)}
          <button class="dk-iconbtn" data-act="copy-id" title="Copy ID">${ic('copy', 16)}</button>
          <button class="dk-iconbtn" data-act="share-id" title="Share">${ic('share', 16)}</button>
        </div>
        <div class="dk-grid2">
          <div class="dk-field"><label>Doctor Name</label><input data-field="profile.name" value="${esc(p.name)}"></div>
          <div class="dk-field"><label>Specialization</label><input data-field="profile.specialization" value="${esc(p.specialization)}"></div>
          <div class="dk-field"><label>Registration No.</label><input data-field="profile.regNo" value="${esc(p.regNo)}"></div>
          <div class="dk-field"><label>Registration Council</label><input data-field="profile.registrationCouncil" value="${esc(p.registrationCouncil || '')}"></div>
          <div class="dk-field"><label>Qualification</label><input data-field="profile.qualification" value="${esc(p.qualification || '')}"></div>
          <div class="dk-field"><label>Username</label><input data-field="profile.username" value="${esc(p.username || '')}"></div>
          <div class="dk-field"><label>ABDM HPR ID (14 digits)</label><input data-field="profile.hprId" value="${esc(p.hprId || '')}" placeholder="14-digit HPR ID" inputmode="numeric" maxlength="14"></div>
          <div class="dk-field"><label>Mobile Number</label><input data-field="profile.mobile" value="${esc(p.mobile)}"></div>
          <div class="dk-field" style="grid-column:1/-1" id="dkGoogleClinicMount"></div>
          <div class="dk-field"><label>Clinic Name</label><input data-field="profile.clinicName" value="${esc(p.clinicName)}"></div>
          <div class="dk-field" style="grid-column:1/-1"><label>Clinic Address</label><input data-field="profile.clinicAddress" value="${esc(p.clinicAddress)}" placeholder="Full street address for Google Maps"></div>
          <div class="dk-field" style="grid-column:1/-1"><label>Consultation Timings</label><textarea data-field="profile.clinicTimings" rows="3" placeholder="Mon–Sat hours from Google or enter manually">${esc(p.clinicTimings || '')}</textarea></div>
          <div class="dk-field" style="grid-column:1/-1"><label>Google Maps link (optional)</label><input data-field="profile.clinicMapsUrl" value="${esc(p.clinicMapsUrl || p.googleMapsUri || '')}" placeholder="https://maps.google.com/..."></div>
          ${p.googleProfileLinked ? `<div class="dk-field" style="grid-column:1/-1"><span class="dk-badge ok">Linked with Google</span> <button type="button" class="dk-btn sm secondary" data-act="unlink-google">Unlink</button></div>` : ''}
          <div class="dk-field"><label>Latitude (optional)</label><input data-field="profile.clinicLat" value="${esc(p.clinicLat || '')}"></div>
          <div class="dk-field"><label>Longitude (optional)</label><input data-field="profile.clinicLng" value="${esc(p.clinicLng || '')}"></div>
          <div class="dk-field"><label>Unique Doctor ID</label><input data-field="profile.doctorId" value="${esc(p.doctorId)}"></div>
          <div class="dk-field"><label>Live Status</label>
            <select data-field="profile.doctorStatus">
              ${['available','in_consultation','away'].map((s) => `<option value="${s}" ${p.doctorStatus===s?'selected':''}>${s}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="dk-row" style="flex-wrap:wrap;gap:8px;align-items:center">
          ${p.abdmHprVerified
            ? `<span class="dk-badge ok">ABDM HPR Verified (Sandbox)</span>`
            : `<span class="dk-badge">ABDM HPR not verified</span>`}
          <button class="dk-btn sm" data-act="verify-hpr">Verify HPR via ABDM Sandbox</button>
        </div>
        <button class="dk-btn secondary" data-act="save-profile">Save Profile</button>
      </div>` : ''}
      ${sub === 'letterhead' ? `
      <div class="dk-card">
        <h2 class="dk-h2">Prescription Letterhead</h2>
        <p class="dk-fine">${(window.LavKareRxLetterhead && LavKareRxLetterhead.hasCustomLetterhead(lh))
          ? '<span class="dk-badge ok">Custom letterhead active</span> — prescriptions use your uploaded header.'
          : '<span class="dk-badge">Default LavKare letterhead</span> — upload a custom header to switch automatically.'}</p>
        <div class="dk-field"><label>Clinic Header Title</label><input data-field="profile.letterhead.headerTitle" value="${esc(lh.headerTitle || p.clinicName || '')}"></div>
        <div class="dk-field"><label>Doctor Credentials Line</label><input data-field="profile.letterhead.credentials" value="${esc(lh.credentials || [p.qualification, p.specialization].filter(Boolean).join(' · '))}"></div>
        <div class="dk-field"><label>Address / Contact Bar</label><input data-field="profile.letterhead.addressBar" value="${esc(lh.addressBar || [p.clinicAddress, p.mobile].filter(Boolean).join(' · '))}"></div>
        <div class="dk-field"><label>Signature Name (typed fallback)</label><input data-field="profile.letterhead.signatureName" value="${esc(lh.signatureName || p.name || '')}"></div>
        <div class="dk-grid2">
          <div class="dk-field"><label>Top safe margin (px)</label><input type="range" min="0" max="200" data-field="profile.letterhead.topMarginPx" value="${esc(lh.topMarginPx != null ? lh.topMarginPx : 24)}"><div class="dk-fine">${esc(lh.topMarginPx != null ? lh.topMarginPx : 24)}px</div></div>
          <div class="dk-field"><label>Bottom safe margin (px)</label><input type="range" min="0" max="200" data-field="profile.letterhead.bottomMarginPx" value="${esc(lh.bottomMarginPx != null ? lh.bottomMarginPx : 48)}"><div class="dk-fine">${esc(lh.bottomMarginPx != null ? lh.bottomMarginPx : 48)}px</div></div>
        </div>
        <div class="dk-row" style="flex-wrap:wrap;margin-bottom:12px;gap:8px">
          <label class="dk-btn sm secondary">Custom letterhead image<input type="file" accept="image/png,image/jpeg,image/jpg" data-act="upload-custom-lh" hidden></label>
          <label class="dk-btn sm secondary">Scan paper Rx pad<input type="file" accept="image/png,image/jpeg,image/jpg" data-act="upload-rx-pad" hidden></label>
          <label class="dk-btn sm secondary">Digital Signature<input type="file" accept="image/*" data-act="upload-sig" hidden></label>
          ${(lh.customImageDataUrl || lh.headerBannerDataUrl) ? `<button class="dk-btn sm secondary" data-act="clear-custom-lh">Use Default LavKare</button>` : ''}
        </div>
        <p class="dk-fine">Upload a photo of your printed prescription pad to auto-fill blank clinic fields (when AI is configured) and use the header as custom letterhead.</p>
        <p class="dk-eyebrow" style="text-align:center">Live preview</p>
        <div class="dk-lh-preview" id="dkLhLive">
          ${(lh.customImageDataUrl || lh.headerBannerDataUrl) ? `<img src="${esc(lh.customImageDataUrl || lh.headerBannerDataUrl)}" alt="Custom letterhead" style="width:100%;max-height:120px;object-fit:cover;border-radius:8px;margin-bottom:8px">` : ''}
          <div class="lh-top">
            <img class="lh-logo" src="${esc((lh.customImageDataUrl || lh.headerBannerDataUrl) ? (lh.logoDataUrl || '') : '/assets/lavkare-logo.png') || '/assets/lavkare-logo.png'}" alt="LavKare" onerror="this.src='/assets/lavkare-logo.png'">
            <div>
              <div class="lh-title">${esc(p.name || lh.headerTitle || 'Doctor')}</div>
              <div class="lh-cred">${esc(lh.credentials || [p.qualification, p.specialization].filter(Boolean).join(' · '))}</div>
              <div class="dk-fine">Reg. No. ${esc(p.regNo || '—')} · ${esc(p.registrationCouncil || '')}</div>
            </div>
          </div>
          <div class="lh-bar">${esc(lh.addressBar || [p.clinicName, p.clinicAddress, p.mobile].filter(Boolean).join(' · '))}</div>
          <div style="margin:8px 0;height:40px;background:#f5f7f8;border-radius:4px"></div>
          <div class="lh-sig">${lh.signatureDataUrl ? `<img src="${esc(lh.signatureDataUrl)}" alt="">` : ''}<div>${esc(lh.signatureName || p.name)}</div><div class="dk-fine">Reg. No. ${esc(p.regNo || '—')}</div></div>
          <div class="dk-fine" style="margin-top:10px;text-align:center">Digital consultation facilitated by LavKare · Prescribed independently by ${esc(p.name || 'Doctor')}</div>
        </div>
        <button class="dk-btn secondary" style="margin-top:12px" data-act="save-profile">Save Letterhead</button>
        <button class="dk-btn sm" style="margin-top:8px;width:auto" data-act="preview-blank-rx">Preview blank Rx PDF</button>
      </div>` : ''}
      ${sub === 'meds' ? renderMedInventory() : ''}
      ${sub === 'tests' ? renderTestInventory() : ''}
      ${complianceHTML()}`;
  }

  function renderMedInventory() {
    return `<div class="dk-card">
      <div class="dk-between"><h2 class="dk-h2" style="margin:0">My Medicine Inventory</h2>
        <button class="dk-btn sm" data-act="med-add">${ic('plus', 16)} Add</button></div>
      <p class="dk-fine" style="margin:6px 0 12px">Brand / Generic · Strength · Form · Default dose code</p>
      ${S.medicines.map((m) => `
        <div class="dk-crud-row">
          <div>
            <strong>${esc(m.brand)}</strong> <span class="dk-muted">(${esc(m.generic)})</span>
            <div class="meta">${esc(m.strength)} · ${esc(m.form)} · Dose ${esc(m.defaultDose)}</div>
          </div>
          <div class="dk-crud-actions">
            <button class="dk-iconbtn" data-act="med-edit" data-id="${esc(m.id)}" title="Edit">${ic('chev', 16)}</button>
            <button class="dk-iconbtn danger" data-act="med-del" data-id="${esc(m.id)}" title="Delete">${ic('trash', 16)}</button>
          </div>
        </div>`).join('')}
    </div>`;
  }

  function renderTestInventory() {
    return `<div class="dk-card">
      <div class="dk-between"><h2 class="dk-h2" style="margin:0">Tests Inventory</h2>
        <button class="dk-btn sm" data-act="test-add">${ic('plus', 16)} Add</button></div>
      <p class="dk-fine" style="margin:6px 0 12px">Pre-consultation &amp; follow-up panels with prep notes</p>
      ${S.tests.map((t) => `
        <div class="dk-crud-row">
          <div>
            <strong>${esc(t.name)}</strong>
            <div class="meta">${esc(t.prep || '—')}</div>
          </div>
          <div class="dk-crud-actions">
            <button class="dk-iconbtn" data-act="test-edit" data-id="${esc(t.id)}">${ic('chev', 16)}</button>
            <button class="dk-iconbtn danger" data-act="test-del" data-id="${esc(t.id)}">${ic('trash', 16)}</button>
          </div>
        </div>`).join('')}
    </div>`;
  }

  /* —— Consultation —— */
  function getAppt(id) {
    return S.appointments.find((a) => a.id === id);
  }

  function startConsult(id) {
    const a = getAppt(id);
    if (!a) return;
    const labs = (a.labs && a.labs.length)
      ? a.labs.map((l) => ({ ...l, checked: !!l.checked }))
      : ((window.LavKareAI && window.LavKareAI.FALLBACK_LABS) || []).map((l) => ({ ...l, checked: false }));
    S.ui.consult = {
      apptId: id,
      stage: a.hasReports || labs.length ? 'A' : 'B',
      labs,
      selectedLabs: [],
      rxMeds: [],
      orderedTests: [],
      consultationId: 'LK-C-' + Date.now().toString(36).toUpperCase(),
      startedAt: Date.now(),
      callTimer: 0,
    };
    S.draft = {
      ...S.draft,
      medQuery: '',
      medStrength: '',
      medForm: 'Tab',
      doseFreq: '1-0-1',
      doseMeal: 'AF',
      doseDur: '5d',
      diagnosis: '',
      testQuery: '',
      adviceTags: [],
      adviceText: '',
      disposition: 'complete',
      referralName: '',
      referralNote: '',
      followUp: addDaysISO(7),
      customLab: '',
      showMedSuggest: false,
      showTestSuggest: false,
    };
    S.smartAdvice = null;
    S.scheduleXWarn = '';
    S.medicineSuggest = [];
    S.ui.meetCollapsed = false;
    S.ui.completedView = null;
    updateDoctorStatus('in_consultation');
    save();
    startCallTimer();
    render();
  }

  let callTimerId;
  function startCallTimer() {
    clearInterval(callTimerId);
    callTimerId = setInterval(() => {
      if (!S.ui.consult) return clearInterval(callTimerId);
      S.ui.consult.callTimer = Math.floor((Date.now() - S.ui.consult.startedAt) / 1000);
      const el = $('#dkCallTimer');
      if (el) el.textContent = fmtTimer(S.ui.consult.callTimer);
    }, 1000);
  }
  function fmtTimer(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function renderConsult() {
    const c = S.ui.consult;
    const a = getAppt(c.apptId);
    if (!a) return '<p>Appointment missing</p>';
    const collapsed = S.ui.meetCollapsed;
    const room = a.jitsiRoom || '';
    const joinHint = a.joinPath ? `Patient join: ${a.joinPath}` : '';
    const clinicalTabs = `
      <div class="dk-mobile-tabs" role="tablist">
        <button type="button" data-act="consult-tab" data-tab="reports" aria-selected="${(S.ui.consultTab || 'reports') === 'reports'}">Reports</button>
        <button type="button" data-act="consult-tab" data-tab="rx" aria-selected="${(S.ui.consultTab || 'reports') === 'rx'}">Prescription</button>
        <button type="button" data-act="consult-tab" data-tab="notes" aria-selected="${(S.ui.consultTab || 'reports') === 'notes'}">Notes</button>
      </div>`;
    return `
      <div class="dk-consult" id="dkConsult">
        <div class="dk-consult-top">
          <button class="dk-iconbtn" data-act="exit-consult" aria-label="Back">${ic('back', 18)}</button>
          <h1>${esc(a.patientName)} · ${esc(c.consultationId)}</h1>
          ${paymentBadgeHTML(a, false)}
          <button class="dk-iconbtn" data-act="toggle-meet" aria-label="Minimize video">${collapsed ? ic('expand', 18) : ic('collapse', 18)}</button>
        </div>
        <div class="dk-split ${collapsed ? 'video-min' : ''}">
          <aside class="dk-meet ${collapsed ? 'collapsed pip' : ''}" id="dkMeetPane">
            <div class="dk-meet-bar">
              ${ic('video', 14)} Consultation room
              <span id="dkCallTimer" style="margin-left:auto;font-variant-numeric:tabular-nums">${fmtTimer(c.callTimer || 0)}</span>
            </div>
            <div class="dk-meet-body">
              <div id="dkJitsiRoot" class="dk-jitsi-root"></div>
              <div class="dk-pip-bar">
                <strong>Live</strong>
                <button class="dk-btn sm secondary" data-act="meet-mute" type="button">Mute</button>
                <button class="dk-btn sm secondary" data-act="meet-cam" type="button">Camera</button>
                <button class="dk-btn sm" data-act="toggle-meet" type="button">Expand</button>
              </div>
              <div class="dk-meet-actions">
                <button class="dk-btn sm" data-act="toggle-meet" type="button">Minimize Video</button>
                ${a.meetLink ? `<button class="dk-btn sm secondary" data-act="open-meet" data-url="${esc(a.meetLink)}" type="button">Open Meet</button>` : ''}
              </div>
              <div class="dk-fine" style="opacity:.75;text-align:center">${esc(joinHint)}</div>
            </div>
          </aside>
          <section class="dk-clinical" data-consult-tab="${esc(S.ui.consultTab || 'reports')}">
            ${clinicalTabs}
            <div class="dk-clinical-panels">
              ${c.stage === 'A' ? renderStageA(a, c) : renderStageB(a, c)}
            </div>
          </section>
        </div>
        ${a.meetLink ? `<div class="dk-meet-float">
          <button class="dk-btn sm" data-act="open-meet" data-url="${esc(a.meetLink)}" type="button">Open Meet</button>
          <button class="dk-btn sm secondary" data-act="toggle-meet" type="button">Back to Workspace</button>
        </div>` : ''}
      </div>`;
  }

  function mountConsultRoom() {
    const a = getAppt(S.ui.consult?.apptId);
    const el = document.getElementById('dkJitsiRoot');
    if (!a || !el || !window.LavKareConsultRoom) return;
    if (!a.jitsiRoom) {
      el.innerHTML = `<div class="dk-pip-demo"><span>Room pending — ask patient to open their join link after payment.</span></div>`;
      return;
    }
    LavKareConsultRoom.mount(el, {
      roomName: a.jitsiRoom,
      displayName: S.profile?.name || S.user?.name || 'Doctor',
      subject: 'LavKare · ' + (a.bookingRef || a.id),
    }).catch((err) => {
      el.innerHTML = `<div class="dk-pip-demo"><span>${esc(err.message || 'Video unavailable')}</span></div>`;
    });
  }

  function renderStageA(a, c) {
    return `
      <p class="dk-eyebrow">Stage A</p>
      <h2 class="dk-h2">Patient Reports &amp; Lab Checklist</h2>
      <div class="dk-card" style="margin-bottom:12px">
        <div class="dk-row">
          ${ic('file', 20)}
          <div>
            <strong>Uploaded reports</strong>
            <div class="dk-fine">${a.hasReports ? 'Lab PDF / image attached by patient' : 'No file attached — using extracted / demo values'}</div>
          </div>
        </div>
        ${a.reportNote ? `<p class="dk-small" style="margin:10px 0 0;padding:10px;background:#f5f7f8;border-radius:10px">${esc(a.reportNote)}</p>` : ''}
        <button class="dk-btn sm secondary" style="margin-top:10px;width:auto" data-act="ai-extract">Extract key values (AI / fallback)</button>
      </div>
      <p class="dk-small dk-muted" style="margin:0 0 8px">Tap checkboxes to highlight values for the letterhead.</p>
      ${c.labs.map((l, i) => `
        <label class="dk-lab-item" data-act="toggle-lab" data-i="${i}">
          <input type="checkbox" data-lab-i="${i}" ${l.checked ? 'checked' : ''}>
          <div>
            <div class="val">${esc(l.name)}: ${esc(l.value)} ${esc(l.unit || '')}</div>
            <span class="dk-badge ${l.flag === 'Low' || l.flag === 'High' ? (l.flag === 'High' ? 'bad' : 'warn') : 'ok'}">${esc(l.flag || 'Noted')}</span>
          </div>
        </label>`).join('') || '<div class="dk-card dk-muted">No lab values yet.</div>'}
      <div class="dk-row" style="margin-top:10px">
        <input id="dkCustomLab" placeholder="+ Add custom value (e.g. CRP: 12 mg/L)" style="flex:1;min-height:44px;padding:10px 12px;border-radius:12px;border:1px solid var(--dk-line);background:#fff">
        <button class="dk-btn sm" style="width:auto" data-act="add-custom-lab">Add</button>
      </div>
      <div class="dk-sticky-cta">
        <button class="dk-btn" data-act="to-stage-b">Close Reports &amp; Move Checked Numbers to Letterhead</button>
      </div>`;
  }

  function renderStageB(a, c) {
    const p = S.profile;
    const lh = p.letterhead;
    const d = S.draft;
    const medMatches = (S.medicineSuggest && S.medicineSuggest.length)
      ? S.medicineSuggest
      : (d.medQuery.length >= 2
        ? S.medicines.filter((m) => `${m.brand || m.brandName} ${m.generic || m.genericName} ${m.strength}`.toLowerCase().includes(d.medQuery.toLowerCase())).slice(0, 6)
          .map((m) => ({
            id: m.id,
            brandName: m.brand || m.brandName,
            genericName: m.generic || m.genericName,
            strength: m.strength,
            form: m.form,
            defaultDosage: m.defaultDose || m.defaultDosage,
            source: 'inventory',
          }))
        : []);
    const testMatches = d.testQuery.length >= 1
      ? S.tests.filter((t) => t.name.toLowerCase().includes(d.testQuery.toLowerCase())).slice(0, 6)
      : [];
    const doseHuman = translateDose(d.doseFreq, d.doseMeal, d.doseDur, d.medForm);
    const useCustom = window.LavKareRxLetterhead && LavKareRxLetterhead.hasCustomLetterhead(lh);

    return `
      <div class="dk-rx-letterhead">
        ${useCustom && (lh.customImageDataUrl || lh.headerBannerDataUrl)
          ? `<img src="${esc(lh.customImageDataUrl || lh.headerBannerDataUrl)}" alt="" style="width:100%;max-height:72px;object-fit:cover;border-radius:8px;margin-bottom:8px">`
          : ''}
        <div class="lh-top">
          <img class="lh-logo" src="${esc(useCustom ? (lh.logoDataUrl || '/assets/lavkare-logo.png') : '/assets/lavkare-logo.png')}" alt="LavKare">
          <div>
            <div style="font-weight:800;color:var(--dk-tint-2)">${esc(p.name || lh.headerTitle)}</div>
            <div class="dk-fine">${esc(lh.credentials || [p.qualification, p.specialization].filter(Boolean).join(' · '))}</div>
            <div class="dk-fine">Reg. No. ${esc(p.regNo || '—')} · ${esc(lh.addressBar || p.clinicAddress || '')}</div>
          </div>
        </div>
        <div class="dk-between dk-fine">
          <span>Date: ${esc(todayISO())}</span>
          <span>${esc(c.consultationId)}</span>
        </div>
        <div class="dk-fine" style="margin-top:4px">${useCustom ? 'Custom letterhead' : 'Default LavKare letterhead'}</div>
      </div>
      <div class="dk-patient-strip">
        <span><b>${esc(a.patientName)}</b></span>
        <span>${esc(a.age)}y / ${esc(a.gender)}</span>
        <span>Wt ${esc(a.weight)} kg</span>
        <span>CC: ${esc(a.chiefComplaint)}</span>
      </div>
      <div class="dk-field"><label>Diagnosis</label><input data-draft="diagnosis" value="${esc(d.diagnosis || '')}" placeholder="Clinical diagnosis"></div>

      <h2 class="dk-h2">Key Lab Findings</h2>
      <div class="dk-pills">
        ${(c.selectedLabs || []).map((l, i) => `
          <span class="dk-pill">${esc(l.name)}: ${esc(l.value)} ${esc(l.unit || '')}
            <button data-act="remove-lab-pill" data-i="${i}" aria-label="Remove">×</button>
          </span>`).join('') || '<span class="dk-fine">None selected — add from Stage A or custom.</span>'}
      </div>

      <h2 class="dk-h2">Rapid Prescription</h2>
      <div class="dk-card dk-stack">
        <div class="dk-suggest-wrap">
          <div class="dk-field" style="margin:0"><label>Medicine</label>
            <input id="dkMedInput" data-draft="medQuery" value="${esc(d.medQuery)}" placeholder="Type 2+ letters…" autocomplete="off">
          </div>
          ${d.showMedSuggest && medMatches.length ? `<div class="dk-suggest">${medMatches.map((m) => `
            <button type="button" data-act="pick-med-obj" data-brand="${esc(m.brandName || m.brand || '')}" data-generic="${esc(m.genericName || m.generic || '')}" data-strength="${esc(m.strength || '')}" data-form="${esc(m.form || 'Tab')}" data-dose="${esc(m.defaultDosage || m.defaultDose || '')}" data-id="${esc(m.id || '')}" data-source="${esc(m.source || '')}"><strong>${esc(m.brandName || m.brand)}</strong> ${esc(m.strength)} · ${esc(m.form)} <span class="dk-muted">(${esc(m.genericName || m.generic || '')}${m.source === 'reference' ? ' · ref' : ''})</span></button>`).join('')}</div>` : ''}
        </div>
        ${S.scheduleXWarn ? `<div class="dk-alert" style="background:#FDE8EC;color:#B8001A;padding:10px;border-radius:10px;font-size:13px">${esc(S.scheduleXWarn)}</div>` : ''}
        <div class="dk-grid2">
          <div class="dk-field"><label>Strength</label><input data-draft="medStrength" value="${esc(d.medStrength)}" placeholder="500mg"></div>
          <div class="dk-field"><label>Form</label>
            <select data-draft="medForm">
              ${['Tab', 'Cap', 'Syp', 'Inj', 'Cream', 'Drops'].map((f) => `<option ${d.medForm === f ? 'selected' : ''}>${f}</option>`).join('')}
            </select>
          </div>
        </div>
        <div>
          <label class="dk-fine">Frequency</label>
          <div class="dk-chips">${FREQ_CHIPS.map((f) => `<button type="button" class="dk-chip ${d.doseFreq === f ? 'on' : ''}" data-act="set-freq" data-v="${f}">${f}</button>`).join('')}</div>
          <input data-draft="doseFreq" value="${esc(d.doseFreq)}" placeholder="1-0-1 or BD" style="min-height:40px;padding:8px 12px;border-radius:10px;border:1px solid var(--dk-line);width:100%">
        </div>
        <div>
          <label class="dk-fine">Meal / Timing</label>
          <div class="dk-chips">${MEAL_CHIPS.map((m) => `<button type="button" class="dk-chip ${d.doseMeal === m.c ? 'on' : ''}" data-act="set-meal" data-v="${m.c}">${m.c}</button>`).join('')}</div>
        </div>
        <div>
          <label class="dk-fine">Duration</label>
          <div class="dk-chips">${DUR_CHIPS.map((x) => `<button type="button" class="dk-chip ${d.doseDur === x ? 'on' : ''}" data-act="set-dur" data-v="${x}">${x}</button>`).join('')}</div>
          <input data-draft="doseDur" value="${esc(d.doseDur)}" placeholder="5d" style="min-height:40px;padding:8px 12px;border-radius:10px;border:1px solid var(--dk-line);width:100%;margin-top:6px">
        </div>
        <div class="dk-translate">${esc(doseHuman)}</div>
        <div class="dk-row" style="gap:8px;flex-wrap:wrap">
          <button class="dk-btn secondary" data-act="add-rx-med">${ic('plus', 16)} Add Medicine</button>
          <button class="dk-btn sm secondary" data-act="save-med-inventory">Save to my inventory</button>
        </div>
      </div>

      ${c.rxMeds.length ? `<table class="dk-rx-table"><thead><tr><th>#</th><th>Medicine</th><th>Dose</th><th></th></tr></thead><tbody>
        ${c.rxMeds.map((m, i) => `<tr>
          <td>${i + 1}</td>
          <td><strong>${esc(m.name)}</strong> ${esc(m.strength)} ${esc(m.form)}<div class="dk-fine">${esc(m.human)}</div>${m.instructions ? `<div class="dk-fine">${esc(m.instructions)}</div>` : ''}</td>
          <td>${esc(m.freq)} · ${esc(m.meal)} · ${esc(m.dur)}</td>
          <td><button class="dk-iconbtn danger" data-act="rx-del" data-i="${i}">${ic('trash', 14)}</button></td>
        </tr>`).join('')}
      </tbody></table>
      <button class="dk-btn sm" style="width:auto;margin:8px 0" data-act="smart-instructions">Smart Instructions (AI)</button>
      ${S.smartAdvice ? `<div class="dk-card" style="margin-bottom:12px"><strong>Patient instructions</strong>
        <ul>${(S.smartAdvice.perMedicine || []).map((x) => `<li><strong>${esc(x.medicine)}</strong> — ${esc(x.instructions)}</li>`).join('')}</ul>
        <div class="dk-fine">${(S.smartAdvice.generalAdvice || []).map(esc).join(' ')}</div>
        ${(S.smartAdvice.missingFields || []).length ? `<div class="dk-alert" style="margin-top:8px;color:#9A5B00">Missing: ${esc((S.smartAdvice.missingFields || []).join('; '))}</div>` : ''}
      </div>` : ''}` : ''}

      <h2 class="dk-h2">Next Follow-Up</h2>
      <div class="dk-card">
        <div class="dk-chips">
          <button type="button" class="dk-chip" data-act="fu" data-n="3">+3 Days</button>
          <button type="button" class="dk-chip" data-act="fu" data-n="7">+1 Week</button>
          <button type="button" class="dk-chip" data-act="fu" data-n="15">+15 Days</button>
          <button type="button" class="dk-chip" data-act="fu" data-n="30">+1 Month</button>
        </div>
        <div class="dk-field" style="margin:8px 0 0"><label>Follow-up date</label>
          <input type="date" data-draft="followUp" value="${esc(d.followUp)}">
        </div>
      </div>

      <h2 class="dk-h2">Recommended Tests &amp; Advice</h2>
      <div class="dk-card dk-stack">
        <div class="dk-suggest-wrap">
          <div class="dk-field" style="margin:0"><label>Search tests inventory</label>
            <input data-draft="testQuery" value="${esc(d.testQuery)}" placeholder="CBC, HbA1c…" autocomplete="off">
          </div>
          ${d.showTestSuggest && testMatches.length ? `<div class="dk-suggest">${testMatches.map((t) => `
            <button type="button" data-act="pick-test" data-id="${esc(t.id)}"><strong>${esc(t.name)}</strong><div class="dk-fine">${esc(t.prep)}</div></button>`).join('')}</div>` : ''}
        </div>
        <div class="dk-pills">${(c.orderedTests || []).map((t, i) => `
          <span class="dk-pill">${esc(t.name)}${t.prep ? ` · ${esc(t.prep)}` : ''}
            <button data-act="test-pill-del" data-i="${i}">×</button>
          </span>`).join('')}</div>
        <div>
          <label class="dk-fine">Dietary &amp; general advice</label>
          <div class="dk-chips">${ADVICE_TAGS.map((tag) => `
            <button type="button" class="dk-chip ${d.adviceTags.includes(tag) ? 'on' : ''}" data-act="toggle-advice" data-v="${esc(tag)}">${esc(tag)}</button>`).join('')}</div>
          <textarea data-draft="adviceText" placeholder="Shorthand notes…">${esc(d.adviceText)}</textarea>
          <button class="dk-btn sm secondary" style="width:auto;margin-top:8px" data-act="ai-polish">Polish with AI (SOAP advice)</button>
        </div>
      </div>

      <h2 class="dk-h2">Clinical AI</h2>
      <div class="dk-card dk-stack">
        <p class="dk-fine" style="margin:0">Calm helpers for triage notes, SOAP structuring, and telemedicine Rx safety (Schedule X / narcotics).</p>
        <div class="dk-row" style="flex-wrap:wrap;gap:8px">
          <button class="dk-btn sm secondary" data-act="ai-soap">SOAP from shorthand</button>
          <button class="dk-btn sm secondary" data-act="ai-rx-safety">Rx safety check</button>
        </div>
        ${S.ui.aiPanel ? `<div class="dk-fine" style="white-space:pre-wrap;background:#f5f7f8;border-radius:10px;padding:10px">${esc(S.ui.aiPanel)}</div>` : ''}
      </div>

      <h2 class="dk-h2">Disposition</h2>
      <div class="dk-toggle-row">
        <button type="button" data-act="set-disp" data-v="complete" aria-pressed="${d.disposition === 'complete'}">Prescription Complete</button>
        <button type="button" data-act="set-disp" data-v="refer" aria-pressed="${d.disposition === 'refer'}">Refer to Another Doctor</button>
      </div>
      ${d.disposition === 'refer' ? `
      <div class="dk-card">
        <div class="dk-field"><label>Referred Doctor Name / Specialty</label><input data-draft="referralName" value="${esc(d.referralName)}" placeholder="Dr. … / Cardiology"></div>
        <div class="dk-field"><label>Optional Referral Instructions</label><textarea data-draft="referralNote">${esc(d.referralNote)}</textarea></div>
      </div>` : ''}
      ${a.paymentStatus !== 'verified' ? `
      <div class="dk-payment-reminder">
        <div class="dk-fine">Fee not verified yet for this consult.</div>
        <button class="dk-btn sm" data-act="confirm-paid" data-id="${esc(a.id)}">Confirm Fee Received (₹${esc(a.feeAmount || 0)})</button>
      </div>` : ''}

      <div class="dk-sticky-cta" style="margin-top:16px">
        <button class="dk-btn" data-act="session-complete">${ic('check', 18)} Session Complete</button>
      </div>`;
  }

  function renderCompletedRx() {
    const rx = S.ui.completedView;
    if (!rx) return '';
    const preview = window.LavKareRxLetterhead
      ? LavKareRxLetterhead.previewHTML({ profile: S.profile, rx })
      : '';
    return `
      <div class="dk-scroll" style="padding-bottom:40px">
        <p class="dk-eyebrow">Session complete</p>
        <h1 class="dk-h1">Digital Prescription</h1>
        <div class="dk-rx-print" id="dkRxPrint">${preview}</div>
        <div class="print-actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
          <button class="dk-btn secondary" style="width:auto" data-act="print-rx">Print / Save PDF</button>
          <button class="dk-btn" style="width:auto" data-act="back-home">Back to Home</button>
        </div>
        ${complianceHTML()}
      </div>`;
  }

  /* —— Shell —— */
  function navButtons(where) {
    const tabs = [
      { v: 'home', l: 'Home', i: 'home' },
      { v: 'schedule', l: 'Schedule', i: 'cal' },
      { v: 'earnings', l: 'Earnings', i: 'rupee' },
      { v: 'profile', l: 'Profile', i: 'user' },
    ];
    return tabs
      .map((t) => `<button class="dk-navbtn" data-act="tab" data-v="${t.v}"${S.ui.tab === t.v ? ' aria-current="page"' : ''}>${ic(t.i, where === 'side' ? 20 : 22)}<span>${t.l}</span></button>`)
      .join('');
  }

  function mainTabHTML() {
    if (S.ui.tab === 'home') return renderHome();
    if (S.ui.tab === 'schedule') return renderSchedule();
    if (S.ui.tab === 'earnings') return renderEarnings();
    return renderProfile();
  }

  function render() {
    const root = $('#dkApp');
    if (!root) return;
    const inConsult = !!S.ui.consult;
    const showCompleted = !!S.ui.completedView && !inConsult;

    root.innerHTML = `
      <div class="dk-shell">
        <header class="dk-brandbar">
          <img src="/assets/lavkare-logo.png" alt="LavKare">
          <span>Doctor workspace</span>
        </header>
        ${inConsult ? renderConsult() : `
        <div class="dk-layout">
          <nav class="dk-side" aria-label="Doctor navigation">${navButtons('side')}</nav>
          <div class="dk-main">
            ${showCompleted ? renderCompletedRx() : `<div class="dk-scroll" id="dkScroll">${mainTabHTML()}</div>`}
          </div>
        </div>
        ${!showCompleted ? `<nav class="dk-bottom" aria-label="Doctor tabs">${navButtons('bottom')}</nav>` : ''}
        `}
      </div>
      ${declarationModalHTML()}
      <div class="dk-toast" id="dkToast" role="status"></div>`;

    document.body.classList.toggle('dk-consult-active', inConsult);
    if (inConsult) {
      requestAnimationFrame(() => mountConsultRoom());
    } else if (window.LavKareConsultRoom) {
      LavKareConsultRoom.destroy();
    }
    if (!inConsult && S.ui.tab === 'profile' && (S.ui.profileSub || 'identity') === 'identity') {
      requestAnimationFrame(() => mountGoogleClinicCard());
    }
  }

  async function mountGoogleClinicCard() {
    const mount = document.getElementById('dkGoogleClinicMount');
    if (!mount || !window.LavKareGoogleClinic) return;
    if (S.ui._googleClinicAvailable == null) {
      S.ui._googleClinicAvailable = await LavKareGoogleClinic.isAvailable().catch(() => false);
    }
    if (!S.ui._googleClinicAvailable) {
      mount.innerHTML = '';
      return;
    }
    const st = S.ui.googleClinic || { query: '', results: [], busy: false };
    mount.innerHTML = LavKareGoogleClinic.searchCardHtml({
      query: st.query || '',
      results: st.results || [],
      linked: !!S.profile.googleProfileLinked,
      linkedName: S.profile.clinicName || '',
      busy: !!st.busy,
      hidden: false,
    });
    const searchBtn = document.getElementById('lkGoogleClinicSearch');
    if (searchBtn) {
      searchBtn.onclick = async () => {
        const q = (document.getElementById('lkGoogleClinicQ') || {}).value || '';
        S.ui.googleClinic = { ...(S.ui.googleClinic || {}), query: q, busy: true };
        mountGoogleClinicCard();
        try {
          const out = await LavKareGoogleClinic.search(q);
          if (!out.available || out.limitReached) {
            S.ui._googleClinicAvailable = false;
            toast('Google auto-fill unavailable this month — enter clinic details manually');
            S.ui.googleClinic = { query: q, results: [], busy: false };
          } else {
            S.ui.googleClinic = { query: q, results: out.results || [], busy: false };
          }
        } catch (err) {
          S.ui.googleClinic = { query: q, results: [], busy: false };
          toast(err.message || 'Search failed');
        }
        mountGoogleClinicCard();
      };
    }
    mount.querySelectorAll('.lk-gclinic-pick').forEach((btn) => {
      btn.onclick = async () => {
        const placeId = btn.getAttribute('data-place-id');
        if (!placeId) return;
        S.ui.googleClinic = { ...(S.ui.googleClinic || {}), busy: true };
        mountGoogleClinicCard();
        try {
          const out = await LavKareGoogleClinic.details(placeId);
          const p = out && out.place;
          if (p) {
            S.profile.clinicName = p.clinicName || S.profile.clinicName;
            S.profile.clinicAddress = p.clinicAddress || S.profile.clinicAddress;
            S.profile.clinicTimings = p.clinicTimings || S.profile.clinicTimings;
            if (p.phone) S.profile.mobile = p.phone;
            S.profile.googlePlaceId = p.placeId || placeId;
            S.profile.googleMapsUri = p.googleMapsUri || '';
            S.profile.clinicMapsUrl = p.googleMapsUri || S.profile.clinicMapsUrl || '';
            S.profile.googleProfileLinked = true;
            S.ui.googleClinic = { query: '', results: [], busy: false };
            save();
            toast('Clinic linked with Google — review fields, then Save Profile');
            render();
            return;
          }
        } catch (err) {
          toast(err.message || 'Could not load Google place');
        }
        S.ui.googleClinic = { ...(S.ui.googleClinic || {}), busy: false };
        mountGoogleClinicCard();
      };
    });
  }

  /* —— Actions —— */
  function setByPath(path, value) {
    const parts = path.split('.');
    let obj = S;
    for (let i = 0; i < parts.length - 1; i++) obj = obj[parts[i]];
    obj[parts[parts.length - 1]] = value;
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  async function completeSession() {
    const c = S.ui.consult;
    const a = getAppt(c.apptId);
    if (!a) return;
    const d = S.draft;
    const adviceParts = [...d.adviceTags];
    if (d.adviceText.trim()) adviceParts.push(d.adviceText.trim());
    const rx = {
      id: uid('rx'),
      date: todayISO(),
      consultationId: c.consultationId,
      doctorId: S.profile.doctorId,
      apptId: a.id,
      patientName: a.patientName,
      age: a.age,
      gender: a.gender,
      weight: a.weight,
      chiefComplaint: a.chiefComplaint,
      diagnosis: d.diagnosis || '',
      labs: (c.selectedLabs || []).slice(),
      meds: (c.rxMeds || []).slice(),
      tests: (c.orderedTests || []).slice(),
      advice: adviceParts.join('. '),
      specialAdvice: adviceParts.join('. '),
      followUp: d.followUp,
      referral: d.disposition === 'refer' ? d.referralName : '',
      referralNote: d.disposition === 'refer' ? d.referralNote : '',
    };
    S.prescriptions.unshift(rx);
    a.status = 'completed';
    S.ui.consult = null;
    clearInterval(callTimerId);
    S.ui.completedView = rx;
    S.ui.tab = 'home';
    updateDoctorStatus('available', {
      notification: {
        ts: Date.now(),
        text: `Dr. ${S.profile.name} has finished session with ${a.patientName} and is now FREE`,
        patientName: a.patientName,
      },
    });
    save();
    if (window.LavKareAPI && LavKareAPI.isLoggedIn()) {
      LavKareAPI.savePrescription(rx).catch(() => undefined);
      LavKareAPI.patchAppointment(a.id, { status: 'completed' }).catch(() => undefined);
    }
    render();
    toast('Prescription saved · Appointment completed');
  }

  function onClick(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn) {
      if (S.ui.consult && S.ui.consult.stage === 'B') {
        const inSuggest = e.target.closest('.dk-suggest-wrap');
        if (!inSuggest && (S.draft.showMedSuggest || S.draft.showTestSuggest)) {
          S.draft.showMedSuggest = false;
          S.draft.showTestSuggest = false;
          render();
        }
      }
      return;
    }
    const act = btn.getAttribute('data-act');
    const id = btn.getAttribute('data-id');

    if (act === 'accept-doc-decl') {
      if (!S.ui.docDeclChecked && !($('#dkDocDecl') && $('#dkDocDecl').checked)) {
        return toast('Please tick the declaration checkbox');
      }
      (async () => {
        try {
          await LavKareAPI.recordConsent({
            consentType: 'doctor_declaration',
            accepted: true,
            policyVersion: (window.LavKareLegal && LavKareLegal.ENTITY.policyVersion) || '2026-04-01',
          });
          S.ui.needsDoctorDeclaration = false;
          toast('Declaration recorded');
          LavKareAPI.enablePush().catch(() => undefined);
          render();
        } catch (err) {
          toast(err.message || 'Could not record consent');
        }
      })();
      return;
    }
    if (act === 'tab') {
      if (S.ui.needsDoctorDeclaration) return toast('Accept Doctor Declaration first');
      S.ui.tab = btn.getAttribute('data-v');
      S.ui.completedView = null;
      render();
      return;
    }
    if (act === 'profile-sub') {
      S.ui.profileSub = btn.getAttribute('data-v');
      render();
      return;
    }
    if (act === 'start-consult' || act === 'open-consult') {
      if (S.ui.needsDoctorDeclaration) return toast('Accept Doctor Declaration first');
      startConsult(id);
      return;
    }
    if (act === 'pay-accept' || act === 'pay-reject-refund' || act === 'pay-reject-unpaid') {
      const decision = act === 'pay-accept' ? 'accept' : act === 'pay-reject-refund' ? 'reject_refund' : 'reject_unpaid';
      let reason = '';
      if (decision !== 'accept') {
        reason = prompt(decision === 'reject_refund' ? 'Optional rejection reason (refund will be owed)' : 'Optional note to patient') || '';
      }
      (async () => {
        try {
          const res = await LavKareAPI.paymentDecision(id, decision, { reason });
          const idx = S.appointments.findIndex((x) => x.id === id);
          if (idx >= 0 && res.appointment) S.appointments[idx] = res.appointment;
          toast(decision === 'accept' ? 'Appointment confirmed' : 'Decision saved');
          render();
        } catch (err) {
          toast(err.message || 'Decision failed');
        }
      })();
      return;
    }
    if (act === 'reschedule-approve' || act === 'reschedule-reject') {
      const decision = act === 'reschedule-approve' ? 'approved' : 'rejected';
      (async () => {
        try {
          const res = await LavKareAPI.decideReschedule(id, decision);
          const idx = S.appointments.findIndex((x) => x.id === id);
          if (idx >= 0 && res.appointment) S.appointments[idx] = res.appointment;
          toast(decision === 'approved' ? 'Reschedule approved' : 'Reschedule rejected');
          render();
        } catch (err) {
          toast(err.message || 'Reschedule decision failed');
        }
      })();
      return;
    }
    if (act === 'release-meet') {
      (async () => {
        try {
          const res = await LavKareAPI.releaseMeet(id, S.profile.defaultMeetUrl || undefined);
          const idx = S.appointments.findIndex((x) => x.id === id);
          if (idx >= 0 && res.appointment) S.appointments[idx] = res.appointment;
          toast('Meet link shared with patient');
          render();
        } catch (err) {
          toast(err.message || 'Could not share Meet');
        }
      })();
      return;
    }
    if (act === 'delay') {
      const minutes = Number(btn.getAttribute('data-m') || 10);
      (async () => {
        try {
          const res = await LavKareAPI.setDelay(id, minutes, `Running ${minutes} minutes late`);
          const idx = S.appointments.findIndex((x) => x.id === id);
          if (idx >= 0 && res.appointment) S.appointments[idx] = res.appointment;
          toast(`Delay +${minutes}m notified`);
          render();
        } catch (err) {
          toast(err.message || 'Delay update failed');
        }
      })();
      return;
    }
    if (act === 'coord-self') {
      S.profile.isSelfCoordinator = true;
      LavKareAPI.setSelfCoordinator(true).then(() => toast('Self-coordinator enabled')).catch(() => undefined);
      render();
      return;
    }
    if (act === 'coord-assign') {
      S.profile.isSelfCoordinator = false;
      LavKareAPI.setSelfCoordinator(false).catch(() => undefined);
      render();
      return;
    }
    if (act === 'link-coord') {
      const username = ($('#dkCoordUser') && $('#dkCoordUser').value || '').trim();
      if (!username) return toast('Enter coordinator username');
      S.profile.coordinatorUsername = username;
      (async () => {
        try {
          const res = await LavKareAPI.linkCoordinator(username);
          S.linkedCoordinators = [{ ...(res.link || {}), coordinator: res.link?.coordinator }];
          if (res.user) S.profile.isSelfCoordinator = !!res.user.isSelfCoordinator;
          toast('Coordinator linked');
          await hydrateFromApi();
          render();
        } catch (err) {
          toast(err.message || 'Link failed');
        }
      })();
      return;
    }
    if (act === 'view-proof') {
      const a = getAppt(id);
      if (!a || !a.paymentScreenshotUrl) return;
      window.open(a.paymentScreenshotUrl, '_blank');
      return;
    }
    if (act === 'exit-consult') {
      if (confirm('Leave consultation workspace? Progress in this session will be lost.')) {
        S.ui.consult = null;
        clearInterval(callTimerId);
        if (window.LavKareConsultRoom) LavKareConsultRoom.destroy();
        updateDoctorStatus('available');
        save();
        render();
      }
      return;
    }
    if (act === 'toggle-meet') {
      S.ui.meetCollapsed = !S.ui.meetCollapsed;
      const pane = document.getElementById('dkMeetPane');
      const split = document.querySelector('.dk-split');
      if (pane && split) {
        pane.classList.toggle('collapsed', S.ui.meetCollapsed);
        pane.classList.toggle('pip', S.ui.meetCollapsed);
        split.classList.toggle('video-min', S.ui.meetCollapsed);
        return;
      }
      render();
      return;
    }
    if (act === 'meet-mute') {
      if (window.LavKareConsultRoom) LavKareConsultRoom.toggleAudio();
      return;
    }
    if (act === 'meet-cam') {
      if (window.LavKareConsultRoom) LavKareConsultRoom.toggleVideo();
      return;
    }
    if (act === 'consult-tab') {
      S.ui.consultTab = btn.getAttribute('data-tab') || 'reports';
      const clinical = document.querySelector('.dk-clinical');
      if (clinical) clinical.setAttribute('data-consult-tab', S.ui.consultTab);
      document.querySelectorAll('.dk-mobile-tabs button').forEach((b) => {
        b.setAttribute('aria-selected', b.getAttribute('data-tab') === S.ui.consultTab ? 'true' : 'false');
      });
      return;
    }
    if (act === 'open-meet') {
      const url = btn.getAttribute('data-url');
      if (!url) return toast('No Google Meet URL configured');
      const w = window.open(url, 'lavkare-meet', 'popup=yes,width=960,height=640');
      if (!w) window.open(url, '_blank');
      toast('Google Meet opened');
      return;
    }
    if (act === 'toggle-lab') {
      const i = Number(btn.getAttribute('data-i'));
      const box = btn.matches('input') ? btn : btn.querySelector('input[type="checkbox"]');
      if (box && S.ui.consult.labs[i]) S.ui.consult.labs[i].checked = box.checked;
      return;
    }
    if (act === 'add-custom-lab') {
      const input = $('#dkCustomLab');
      const raw = (input && input.value || '').trim();
      if (!raw) return;
      const m = raw.match(/^([^:]+):\s*([\d.]+)\s*(.*)$/);
      S.ui.consult.labs.push(m
        ? { name: m[1].trim(), value: m[2], unit: m[3].trim(), flag: 'Noted', checked: true }
        : { name: raw, value: '', unit: '', flag: 'Noted', checked: true });
      render();
      return;
    }
    if (act === 'to-stage-b') {
      S.ui.consult.selectedLabs = S.ui.consult.labs.filter((l) => l.checked).map((l) => ({ ...l }));
      S.ui.consult.stage = 'B';
      render();
      return;
    }
    if (act === 'remove-lab-pill') {
      S.ui.consult.selectedLabs.splice(Number(btn.getAttribute('data-i')), 1);
      render();
      return;
    }
    if (act === 'ai-extract') {
      const a = getAppt(S.ui.consult.apptId);
      const helper = window.LavKareAI;
      const run = helper ? helper.extractLabValuesFromReport(a.reportNote || '') : Promise.resolve((helper && helper.FALLBACK_LABS) || []);
      run.then((labs) => {
        S.ui.consult.labs = labs.map((l) => ({ ...l, checked: false }));
        toast('Lab values ready');
        render();
      });
      return;
    }
    if (act === 'pick-med') {
      const m = S.medicines.find((x) => x.id === id);
      if (!m) return;
      S.draft.medQuery = `${m.brand || m.brandName} (${m.generic || m.genericName || ''})`;
      S.draft.medStrength = m.strength;
      S.draft.medForm = m.form;
      S.draft.doseFreq = m.defaultDose || m.defaultDosage || S.draft.doseFreq;
      S.draft.showMedSuggest = false;
      S.medicineSuggest = [];
      if (m.id && LavKareAPI.useMyMedicine) LavKareAPI.useMyMedicine(m.id).catch(() => undefined);
      render();
      return;
    }
    if (act === 'pick-med-obj') {
      const brand = btn.getAttribute('data-brand') || '';
      const generic = btn.getAttribute('data-generic') || '';
      S.draft.medQuery = generic ? `${brand} (${generic})` : brand;
      S.draft.medStrength = btn.getAttribute('data-strength') || '';
      S.draft.medForm = btn.getAttribute('data-form') || 'Tab';
      const dose = btn.getAttribute('data-dose');
      if (dose) S.draft.doseFreq = dose;
      S.draft.showMedSuggest = false;
      S.medicineSuggest = [];
      const mid = btn.getAttribute('data-id');
      if (mid && LavKareAPI.useMyMedicine) LavKareAPI.useMyMedicine(mid).catch(() => undefined);
      checkMedScheduleX(S.draft.medQuery);
      render();
      return;
    }
    if (act === 'set-freq') {
      S.draft.doseFreq = btn.getAttribute('data-v');
      render();
      return;
    }
    if (act === 'set-meal') {
      S.draft.doseMeal = btn.getAttribute('data-v');
      render();
      return;
    }
    if (act === 'set-dur') {
      S.draft.doseDur = btn.getAttribute('data-v');
      render();
      return;
    }
    if (act === 'add-rx-med') {
      const name = S.draft.medQuery.trim();
      if (!name) {
        toast('Enter a medicine name');
        return;
      }
      if (!S.draft.doseDur) {
        toast('Set duration (e.g. 5d) before adding');
        return;
      }
      const human = translateDose(S.draft.doseFreq, S.draft.doseMeal, S.draft.doseDur, S.draft.medForm);
      const medRow = {
        name,
        strength: S.draft.medStrength,
        form: S.draft.medForm,
        freq: S.draft.doseFreq,
        meal: S.draft.doseMeal,
        dur: S.draft.doseDur,
        human,
        instructions: '',
      };
      (async () => {
        try {
          const guard = await LavKareAPI.checkScheduleX(name);
          if (guard && !guard.ok) {
            S.scheduleXWarn = (guard.issues || []).map((i) => `${i.drugMatch}: ${i.reason}`).join(' · ')
              || guard.guidance || 'Restricted medicine for telemedicine';
            toast('Schedule X / restricted medicine warning');
            render();
            if (!confirm('This medicine may be restricted for telemedicine. Add anyway?')) return;
          } else {
            S.scheduleXWarn = '';
          }
        } catch (_) {}
        S.ui.consult.rxMeds.push(medRow);
        S.draft.medQuery = '';
        S.draft.medStrength = '';
        S.draft.showMedSuggest = false;
        S.medicineSuggest = [];
        render();
        toast('Medicine added');
      })();
      return;
    }
    if (act === 'save-med-inventory') {
      const name = S.draft.medQuery.trim();
      if (!name) return toast('Enter a medicine first');
      const brand = name.replace(/\s*\(.*$/, '').trim();
      const genericMatch = name.match(/\(([^)]+)\)/);
      LavKareAPI.saveMyMedicine({
        brandName: brand,
        genericName: genericMatch ? genericMatch[1] : '',
        strength: S.draft.medStrength,
        form: S.draft.medForm,
        defaultDosage: S.draft.doseFreq,
        defaultTiming: S.draft.doseMeal,
      }).then((res) => {
        if (res.scheduleX && !res.scheduleX.ok) {
          S.scheduleXWarn = res.scheduleX.guidance || 'Restricted medicine flag';
        }
        toast('Saved to your inventory');
        return hydrateFromApi();
      }).then(() => render()).catch((err) => toast(err.message || 'Could not save medicine'));
      return;
    }
    if (act === 'smart-instructions') {
      const a = getAppt(S.ui.consult?.apptId);
      LavKareAPI.smartInstructions({
        meds: S.ui.consult.rxMeds,
        diagnosis: S.draft.diagnosis || '',
        chiefComplaint: a?.chiefComplaint || '',
        advice: [...S.draft.adviceTags, S.draft.adviceText].filter(Boolean).join('. '),
      }).then((res) => {
        S.smartAdvice = res;
        if (res.scheduleX && !res.scheduleX.ok) {
          S.scheduleXWarn = (res.scheduleX.issues || []).map((i) => i.reason).join(' · ');
        }
        // Attach per-med instructions onto rx lines
        (res.perMedicine || []).forEach((pm) => {
          const hit = (S.ui.consult.rxMeds || []).find((m) => String(m.name).toLowerCase().includes(String(pm.medicine || '').toLowerCase().slice(0, 8)));
          if (hit && pm.instructions) hit.instructions = pm.instructions;
        });
        if ((res.generalAdvice || []).length) {
          S.draft.adviceText = [S.draft.adviceText, ...res.generalAdvice].filter(Boolean).join('\n');
        }
        toast('Smart instructions ready');
        render();
      }).catch((err) => toast(err.message || 'Smart instructions failed'));
      return;
    }
    if (act === 'clear-custom-lh') {
      S.profile.letterhead.customImageDataUrl = '';
      S.profile.letterhead.headerBannerDataUrl = '';
      S.profile.letterhead.useCustom = false;
      S.profile.letterhead.logoDataUrl = '/assets/lavkare-logo.png';
      save();
      render();
      toast('Reverted to Default LavKare letterhead');
      return;
    }
    if (act === 'unlink-google') {
      S.profile.googlePlaceId = '';
      S.profile.googleMapsUri = '';
      S.profile.googleProfileLinked = false;
      save();
      render();
      toast('Google clinic unlinked');
      return;
    }
    if (act === 'preview-blank-rx') {
      if (!window.LavKareRxLetterhead) return toast('Letterhead module missing');
      LavKareRxLetterhead.openPrint({
        profile: {
          ...S.profile,
          profileUrl: S.profile.username
            ? `https://lavkare.in/d/${encodeURIComponent(S.profile.username)}`
            : '',
        },
        rx: {
          date: todayISO(),
          consultationId: 'PREVIEW',
          patientName: 'Sample Patient',
          age: 30,
          gender: 'F',
          chiefComplaint: 'Preview only',
          diagnosis: '—',
          meds: [
            { name: 'Dolo 650', genericName: 'Paracetamol', strength: '650mg', form: 'Tab', human: '1 tablet in the Morning & Night • After food • for 5 days' },
            { name: 'Cetirizine', genericName: 'Cetirizine', strength: '10mg', form: 'Tab', human: '1 tablet at Night • After food • for 5 days', instructions: 'May cause drowsiness' },
          ],
          advice: 'Rest and hydrate. This is a letterhead preview.',
          followUp: addDaysISO(7),
        },
      });
      return;
    }
    if (act === 'rx-del') {
      S.ui.consult.rxMeds.splice(Number(btn.getAttribute('data-i')), 1);
      render();
      return;
    }
    if (act === 'fu') {
      S.draft.followUp = addDaysISO(Number(btn.getAttribute('data-n')));
      render();
      return;
    }
    if (act === 'pick-test') {
      const t = S.tests.find((x) => x.id === id);
      if (!t) return;
      S.ui.consult.orderedTests.push({ name: t.name, prep: t.prep });
      S.draft.testQuery = '';
      S.draft.showTestSuggest = false;
      render();
      return;
    }
    if (act === 'test-pill-del') {
      S.ui.consult.orderedTests.splice(Number(btn.getAttribute('data-i')), 1);
      render();
      return;
    }
    if (act === 'toggle-advice') {
      const v = btn.getAttribute('data-v');
      const i = S.draft.adviceTags.indexOf(v);
      if (i >= 0) S.draft.adviceTags.splice(i, 1);
      else S.draft.adviceTags.push(v);
      render();
      return;
    }
    if (act === 'ai-polish') {
      const helper = window.LavKareAI;
      const notes = [...S.draft.adviceTags, S.draft.adviceText].filter(Boolean).join('. ');
      const run = helper ? helper.polishClinicalAdvice(notes) : Promise.resolve(notes);
      run.then((text) => {
        S.draft.adviceText = text;
        toast('Advice polished');
        render();
      });
      return;
    }
    if (act === 'ai-soap') {
      const helper = window.LavKareAI;
      const notes = [...S.draft.adviceTags, S.draft.adviceText, (getAppt(S.ui.consult?.apptId) || {}).chiefComplaint].filter(Boolean).join('. ');
      (helper ? helper.soap(notes) : Promise.resolve(null)).then((res) => {
        if (!res) return toast('SOAP unavailable');
        if (res.patientAdvice) S.draft.adviceText = res.patientAdvice;
        const s = res.soap || {};
        S.ui.aiPanel = `S: ${s.subjective || ''}\nO: ${s.objective || ''}\nA: ${s.assessment || ''}\nP: ${s.plan || ''}`;
        toast('SOAP ready');
        render();
      });
      return;
    }
    if (act === 'ai-rx-safety') {
      const helper = window.LavKareAI;
      const rxText = (S.ui.consult?.rxMeds || []).map((m) => `${m.name} ${m.strength || ''}`).join(', ');
      (helper ? helper.rxSafety(rxText, '') : Promise.resolve(null)).then((res) => {
        if (!res) return toast('Rx check unavailable');
        S.ui.aiPanel = res.ok
          ? (res.guidance || 'No flags detected')
          : (res.issues || []).map((i) => `⚠ ${i.drugMatch}: ${i.reason}`).join('\n') + '\n' + (res.guidance || '');
        toast(res.ok ? 'Rx looks clear' : 'Rx flags found');
        render();
      });
      return;
    }
    if (act === 'set-disp') {
      S.draft.disposition = btn.getAttribute('data-v');
      render();
      return;
    }
    if (act === 'session-complete') {
      completeSession();
      return;
    }
    if (act === 'print-rx') {
      const rx = S.ui.completedView;
      if (rx && window.LavKareRxLetterhead) {
        LavKareRxLetterhead.openPrint({
          profile: {
            ...S.profile,
            profileUrl: S.profile.username
              ? `https://lavkare.in/d/${encodeURIComponent(S.profile.username)}`
              : '',
          },
          rx,
        });
      } else {
        window.print();
      }
      return;
    }
    if (act === 'back-home') {
      S.ui.completedView = null;
      S.ui.tab = 'home';
      render();
      return;
    }
    if (act === 'copy-id') {
      const idv = S.profile.doctorId;
      if (navigator.clipboard) navigator.clipboard.writeText(idv).then(() => toast('Doctor ID copied'));
      else toast(idv);
      return;
    }
    if (act === 'share-id') {
      const text = `LavKare Doctor ID: ${S.profile.doctorId} — ${S.profile.name}`;
      if (navigator.share) navigator.share({ title: 'LavKare Doctor', text }).catch(() => {});
      else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('Share text copied'));
      return;
    }
    if (act === 'payout-method') {
      S.profile.payoutMethod = b.getAttribute('data-v') === 'bank' ? 'bank' : 'upi';
      save();
      render();
      return;
    }
    if (act === 'save-profile') {
      S.profile.onlineFee = toNum(S.profile.onlineFee, 0);
      S.profile.inClinicFee = toNum(S.profile.inClinicFee, 0);
      S.profile.clinicFee = S.profile.inClinicFee;
      S.profile.slotCapacity = toNum(S.profile.slotCapacity, 15);
      if (!(S.profile.onlineFee > 0)) {
        toast('Set a positive Online OPD fee before going live');
        return;
      }
      const method = S.profile.payoutMethod === 'bank' ? 'bank' : 'upi';
      if (method === 'upi' && !(S.profile.upiId && String(S.profile.upiId).includes('@'))) {
        toast('Enter a valid UPI ID (name@bank) for payouts');
        return;
      }
      if (method === 'bank') {
        if (!S.profile.accountHolderName || !S.profile.bankAccountNumber || !S.profile.ifscCode) {
          toast('Bank payout needs holder name, account number, and IFSC');
          return;
        }
        S.profile.ifscCode = String(S.profile.ifscCode || '').trim().toUpperCase();
      }
      if (S.profile.panNumber) S.profile.panNumber = String(S.profile.panNumber).trim().toUpperCase();
      save();
      persistDoctorProfile().then(() => toast('Fee & payout settings saved'));
      return;
    }
    if (act === 'verify-hpr') {
      const hprId = String(S.profile.hprId || '').trim();
      if (!hprId) return toast('Enter your 14-digit HPR ID first');
      (async () => {
        try {
          toast('Verifying HPR via ABDM Sandbox…');
          await persistDoctorProfile();
          const res = await LavKareAPI.verifyAbdmHpr(hprId);
          S.profile.abdmHprVerified = !!res.abdmHprVerified;
          S.profile.abdmHprVerifiedAt = res.abdmHprVerifiedAt || null;
          if (res.user) {
            S.profile.hprId = res.user.hprId || S.profile.hprId;
            S.profile.abdmHprVerified = !!res.user.abdmHprVerified;
          }
          save();
          toast(res.badge || 'ABDM HPR Verified (Sandbox)');
          render();
        } catch (err) {
          toast(err.message || 'HPR verification failed');
        }
      })();
      return;
    }
    if (act === 'med-add') {
      const brand = prompt('Brand name');
      if (!brand) return;
      const generic = prompt('Generic name', '') || '';
      const strength = prompt('Strength (e.g. 500mg)', '500mg') || '';
      const form = prompt('Form (Tab/Cap/Syp/Inj/Cream/Drops)', 'Tab') || 'Tab';
      const defaultDose = prompt('Default dose code', '1-0-1') || '1-0-1';
      LavKareAPI.saveMyMedicine({
        brandName: brand, genericName: generic, strength, form, defaultDosage: defaultDose,
      }).then((res) => {
        S.medicines.unshift({
          id: res.medicine.id, brand, brandName: brand, generic, genericName: generic,
          strength, form, defaultDose, defaultDosage: defaultDose,
        });
        save();
        render();
        toast('Medicine added to inventory');
      }).catch((err) => {
        S.medicines.unshift({ id: uid('med'), brand, generic, strength, form, defaultDose });
        save();
        render();
        toast(err.message || 'Saved locally');
      });
      return;
    }
    if (act === 'med-edit') {
      const m = S.medicines.find((x) => x.id === id);
      if (!m) return;
      m.brand = prompt('Brand', m.brand) || m.brand;
      m.generic = prompt('Generic', m.generic) || m.generic;
      m.strength = prompt('Strength', m.strength) || m.strength;
      m.form = prompt('Form', m.form) || m.form;
      m.defaultDose = prompt('Default dose', m.defaultDose) || m.defaultDose;
      save();
      render();
      return;
    }
    if (act === 'med-del') {
      S.medicines = S.medicines.filter((x) => x.id !== id);
      save();
      if (id && LavKareAPI.deleteMyMedicine) {
        LavKareAPI.deleteMyMedicine(id).catch(() => undefined);
      }
      render();
      return;
    }
    if (act === 'test-add') {
      const name = prompt('Test / panel name');
      if (!name) return;
      const prep = prompt('Prep instructions', '') || '';
      S.tests.unshift({ id: uid('test'), name, prep });
      save();
      render();
      return;
    }
    if (act === 'test-edit') {
      const t = S.tests.find((x) => x.id === id);
      if (!t) return;
      t.name = prompt('Name', t.name) || t.name;
      t.prep = prompt('Prep', t.prep) || t.prep;
      save();
      render();
      return;
    }
    if (act === 'test-del') {
      S.tests = S.tests.filter((x) => x.id !== id);
      save();
      render();
      return;
    }
  }

  function onChange(e) {
    const t = e.target;
    if (t.id === 'dkDocDecl') {
      S.ui.docDeclChecked = !!t.checked;
      const btn = document.querySelector('[data-act="accept-doc-decl"]');
      if (btn) btn.disabled = !t.checked;
      return;
    }
    if (t.matches('input[data-act="upload-photo"]') && t.files && t.files[0]) {
      readFileAsDataURL(t.files[0]).then((url) => {
        S.profile.photoDataUrl = url;
        save();
        render();
        toast('Photo updated');
      });
      return;
    }
    if (t.matches('input[data-act="upload-logo"]') && t.files && t.files[0]) {
      readFileAsDataURL(t.files[0]).then((url) => {
        S.profile.letterhead.logoDataUrl = url;
        save();
        render();
      });
      return;
    }
    if (t.matches('input[data-act="upload-custom-lh"]') && t.files && t.files[0]) {
      const file = t.files[0];
      if (file.size > 2.5 * 1024 * 1024) {
        toast('Letterhead image must be under 2.5MB');
        return;
      }
      readFileAsDataURL(file).then((url) => {
        S.profile.letterhead.customImageDataUrl = url;
        S.profile.letterhead.headerBannerDataUrl = url;
        S.profile.letterhead.useCustom = true;
        if (S.profile.letterhead.topMarginPx < 80) S.profile.letterhead.topMarginPx = 120;
        save();
        render();
        toast('Custom letterhead uploaded — auto-selected for prescriptions');
      });
      return;
    }
    if (t.matches('input[data-act="upload-rx-pad"]') && t.files && t.files[0]) {
      const file = t.files[0];
      if (file.size > 4 * 1024 * 1024) {
        toast('Rx pad photo must be under 4MB');
        return;
      }
      readFileAsDataURL(file).then(async (url) => {
        S.profile.letterhead.customImageDataUrl = url;
        S.profile.letterhead.headerBannerDataUrl = url;
        S.profile.letterhead.useCustom = true;
        if (S.profile.letterhead.topMarginPx < 80) S.profile.letterhead.topMarginPx = 120;
        save();
        toast('Pad uploaded as letterhead — extracting fields…');
        try {
          const out = await LavKareAPI.extractLetterhead(url);
          if (!out.available) {
            toast('AI extract unavailable — letterhead image saved; fill fields manually');
          } else {
            const f = out.fields || {};
            if (f.clinicName && !S.profile.clinicName) S.profile.clinicName = f.clinicName;
            if (f.clinicAddress && !S.profile.clinicAddress) S.profile.clinicAddress = f.clinicAddress;
            if (f.qualification && !S.profile.qualification) S.profile.qualification = f.qualification;
            if (f.registrationNumber && !S.profile.regNo) S.profile.regNo = f.registrationNumber;
            if (f.phone && !S.profile.mobile) S.profile.mobile = f.phone;
            if (f.clinicName) S.profile.letterhead.headerTitle = S.profile.letterhead.headerTitle || f.clinicName;
            save();
            toast('Fields extracted from Rx pad — review and Save');
          }
        } catch (err) {
          toast(err.message || 'Extract failed — letterhead image kept');
        }
        render();
      });
      return;
    }
    if (t.matches('input[data-act="upload-sig"]') && t.files && t.files[0]) {
      readFileAsDataURL(t.files[0]).then((url) => {
        S.profile.letterhead.signatureDataUrl = url;
        save();
        render();
      });
      return;
    }
    if (t.matches('input[data-act="upload-upi-qr"]') && t.files && t.files[0]) {
      readFileAsDataURL(t.files[0]).then((url) => {
        S.profile.upiQrDataUrl = url;
        save();
        render();
      });
      return;
    }
    if (t.matches('[data-field]')) {
      setByPath(t.getAttribute('data-field'), t.value);
      const field = t.getAttribute('data-field');
      if (field === 'profile.onlineFee' || field === 'profile.inClinicFee') {
        const online = toNum(S.profile.onlineFee, 500);
        const inClinic = toNum(S.profile.inClinicFee, 400);
        S.appointments.forEach((a) => {
          if (a.paymentStatus !== 'verified') a.feeAmount = a.mode === 'Online Video' ? online : inClinic;
        });
      }
      if (field === 'profile.doctorStatus') {
        updateDoctorStatus(S.profile.doctorStatus || 'available');
      }
      if (field && field.startsWith('profile.')) syncSharedClinic();
      return;
    }
    if (t.matches('[data-draft]')) {
      const key = t.getAttribute('data-draft');
      S.draft[key] = t.value;
      if (key === 'medQuery') {
        S.draft.showMedSuggest = t.value.length >= 2;
        clearTimeout(S._medSearchT);
        if (t.value.length >= 2) {
          S._medSearchT = setTimeout(() => {
            LavKareAPI.searchMedicines(t.value).then((res) => {
              S.medicineSuggest = res.medicines || [];
              checkMedScheduleX(t.value);
              render();
              const inp = $('#dkMedInput');
              if (inp) {
                inp.focus();
                inp.setSelectionRange(inp.value.length, inp.value.length);
              }
            }).catch(() => {
              render();
            });
          }, 220);
        } else {
          S.medicineSuggest = [];
          S.scheduleXWarn = '';
          render();
        }
      } else if (key === 'testQuery') {
        S.draft.showTestSuggest = t.value.length >= 1;
        render();
      } else if (key === 'doseFreq' || key === 'doseMeal' || key === 'doseDur' || key === 'medForm') {
        const tr = document.querySelector('.dk-translate');
        if (tr) tr.textContent = translateDose(S.draft.doseFreq, S.draft.doseMeal, S.draft.doseDur, S.draft.medForm);
      }
    }
  }

  function checkMedScheduleX(text) {
    LavKareAPI.checkScheduleX(text).then((guard) => {
      S.scheduleXWarn = (!guard.ok)
        ? ((guard.issues || []).map((i) => `${i.drugMatch}: ${i.reason}`).join(' · ') || guard.guidance)
        : '';
    }).catch(() => undefined);
  }

  function onKey(e) {
    if (e.key === 'Enter' && e.target.matches('#dkMedInput')) {
      e.preventDefault();
      const add = document.querySelector('[data-act="add-rx-med"]');
      if (add) add.click();
    }
  }

  async function init() {
    load();
    await hydrateFromApi();
    syncSharedClinic();
    render();
    document.addEventListener('click', onClick);
    document.addEventListener('change', onChange);
    document.addEventListener('input', onChange);
    document.addEventListener('keydown', onKey);
    setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      LavKareAPI.listAppointments().then((ap) => {
        if (ap && Array.isArray(ap.appointments)) {
          S.appointments = ap.appointments;
          if (!S.ui.consult) render();
        }
      }).catch(() => undefined);
    }, 10000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
