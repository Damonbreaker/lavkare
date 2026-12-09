'use strict';

const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { DATABASE_URL } = require('./config');

const crypto = require('crypto');

const mem = {
  users: [],
  doctor_coordinators: [],
  appointments: [],
  booking_requests: [],
  prescriptions: [],
  consents: [],
  push_subscriptions: [],
  doctor_payouts: [],
  phone_otps: [],
  abdm_callback_logs: [],
  clinic_state: null,
  audit_events: [],
  doctor_medicines: [],
  google_places_usage: {}, // month_key → counts
};

let pool = null;
let usingMemory = !DATABASE_URL;

function useMemory() {
  return usingMemory;
}

async function query(text, params = []) {
  if (usingMemory) throw new Error('query() not used in memory mode');
  return pool.query(text, params);
}

function uid(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function bookingRef() {
  const n = Math.floor(100000 + Math.random() * 900000);
  return `LK-${n}`;
}

function newJoinToken() {
  return crypto.randomBytes(24).toString('hex');
}

function newJitsiRoom() {
  return `lavkare-${crypto.randomBytes(16).toString('hex')}`;
}

/** Appointment start Instant from date (YYYY-MM-DD) + time (HH:MM). */
function appointmentStartMs(dateStr, timeStr) {
  const d = String(dateStr || '').slice(0, 10);
  const t = String(timeStr || '00:00').slice(0, 5);
  const ms = Date.parse(`${d}T${t}:00+05:30`);
  return Number.isFinite(ms) ? ms : NaN;
}

function joinWindowState(raw) {
  const status = String(raw.status || '').toLowerCase();
  const endedStatuses = new Set(['completed', 'cancelled', 'rejected_refund_due', 'rejected_unpaid']);
  if (endedStatuses.has(status)) {
    return { state: 'ended', message: 'Consultation ended' };
  }
  const paid = ['verified', 'verified_refund_due'].includes(String(raw.payment_status || raw.paymentStatus || ''));
  const liveStatuses = new Set(['confirmed', 'checked_in', 'in_consultation']);
  if (!paid || !liveStatuses.has(status)) {
    if (!paid) return { state: 'pending_payment', message: 'Payment is required before joining' };
    return { state: 'not_ready', message: 'Consultation not started yet' };
  }
  const startMs = appointmentStartMs(raw.date, raw.time);
  if (!Number.isFinite(startMs)) {
    return { state: 'active', message: 'Ready' };
  }
  const now = Date.now();
  const openAt = startMs - 15 * 60 * 1000;
  // Keep room open until marked completed/cancelled (fallback 3h after start)
  const hardClose = startMs + 3 * 60 * 60 * 1000;
  if (now < openAt) {
    return {
      state: 'too_early',
      message: 'Consultation not started yet',
      opensAt: new Date(openAt).toISOString(),
    };
  }
  if (now > hardClose) {
    return { state: 'ended', message: 'Consultation ended' };
  }
  return { state: 'active', message: 'Ready' };
}

async function initDb() {
  if (!DATABASE_URL) {
    usingMemory = true;
    console.warn('[lavkare-api] DATABASE_URL missing — using in-memory store (not durable)');
    await seedMemory();
    return;
  }
  usingMemory = false;
  pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: process.env.PGSSL === 'false' ? false : { rejectUnauthorized: false },
    max: 10,
  });
  await migrate();
  await seedPostgres();
}

async function migrate() {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('patient','doctor','coordinator')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS clinic_state (
      id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
      doctor_name TEXT NOT NULL,
      doctor_id TEXT NOT NULL,
      doctor_status TEXT NOT NULL DEFAULT 'available',
      slot_capacity INT NOT NULL DEFAULT 15,
      online_fee INT NOT NULL DEFAULT 500,
      in_clinic_fee INT NOT NULL DEFAULT 400,
      upi_id TEXT DEFAULT '',
      upi_qr_data_url TEXT DEFAULT '',
      notification JSONB,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      patient_name TEXT NOT NULL,
      age INT,
      gender TEXT,
      weight NUMERIC,
      chief_complaint TEXT,
      date DATE NOT NULL,
      time TEXT NOT NULL,
      mode TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending_payment',
      payment_status TEXT NOT NULL DEFAULT 'unpaid',
      fee_amount INT DEFAULT 0,
      utr_number TEXT DEFAULT '',
      payment_screenshot_url TEXT DEFAULT '',
      meet_link TEXT DEFAULT '',
      has_reports BOOLEAN DEFAULT FALSE,
      labs JSONB DEFAULT '[]'::jsonb,
      report_note TEXT DEFAULT '',
      checked_in_status TEXT DEFAULT 'not_arrived',
      checked_in_at TIMESTAMPTZ,
      data JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS booking_requests (
      id TEXT PRIMARY KEY,
      patient_name TEXT NOT NULL,
      age INT,
      gender TEXT,
      phone TEXT,
      mode TEXT NOT NULL,
      preferred_date DATE,
      preferred_time TEXT,
      payment_note TEXT DEFAULT '',
      report_status TEXT DEFAULT 'No Reports Attached',
      reports_meta TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'incoming',
      data JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS prescriptions (
      id TEXT PRIMARY KEY,
      appt_id TEXT,
      consultation_id TEXT,
      doctor_id TEXT,
      patient_name TEXT,
      payload JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id BIGSERIAL PRIMARY KEY,
      actor_id TEXT,
      actor_role TEXT,
      action TEXT NOT NULL,
      meta JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS doctor_coordinators (
      id TEXT PRIMARY KEY,
      doctor_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      coordinator_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','approved','revoked')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (doctor_user_id, coordinator_user_id)
    );

    CREATE TABLE IF NOT EXISTS consents (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      appointment_id TEXT,
      consent_type TEXT NOT NULL,
      policy_version TEXT NOT NULL,
      accepted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      ip_address TEXT,
      user_agent TEXT
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS doctor_payouts (
      id TEXT PRIMARY KEY,
      appointment_id TEXT NOT NULL UNIQUE,
      doctor_id TEXT NOT NULL,
      gross_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      platform_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
      doctor_net_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','paid')),
      payout_utr TEXT DEFAULT '',
      paid_at TIMESTAMPTZ,
      cf_payment_id TEXT DEFAULT '',
      cashfree_order_id TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS phone_otps (
      id TEXT PRIMARY KEY,
      phone_e164 TEXT NOT NULL,
      otp_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      attempts INT NOT NULL DEFAULT 0,
      last_sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      verified_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS abdm_callback_logs (
      id BIGSERIAL PRIMARY KEY,
      request_id TEXT DEFAULT '',
      path TEXT NOT NULL,
      method TEXT DEFAULT 'POST',
      meta JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  // Widen consent_type check for newer declaration types
  try {
    await query(`ALTER TABLE consents DROP CONSTRAINT IF EXISTS consents_consent_type_check`);
  } catch (_) {}
  try {
    await query(`
      ALTER TABLE consents ADD CONSTRAINT consents_consent_type_check
      CHECK (consent_type IN (
        'doctor_onboarding','doctor_declaration',
        'patient_booking','patient_telemedicine','patient_payment_honesty',
        'dpdp_privacy'
      ))
    `);
  } catch (_) {}

  // Idempotent column extensions for users
  const userCols = [
    ['username', 'TEXT'],
    ['phone', 'TEXT'],
    ['qualification', 'TEXT'],
    ['specialization', 'TEXT'],
    ['registration_number', 'TEXT'],
    ['registration_council', 'TEXT'],
    ['registration_year', 'INT'],
    ['verification_status', "TEXT NOT NULL DEFAULT 'pending'"],
    ['verified_at', 'TIMESTAMPTZ'],
    ['verified_by', 'TEXT'],
    ['certificate_urls', "JSONB DEFAULT '[]'::jsonb"],
    ['is_self_coordinator', 'BOOLEAN NOT NULL DEFAULT TRUE'],
    ['upi_id', "TEXT DEFAULT ''"],
    ['upi_qr_url', "TEXT DEFAULT ''"],
    ['online_fee', 'INT DEFAULT 500'],
    ['in_clinic_fee', 'INT DEFAULT 400'],
    ['default_meet_url', "TEXT DEFAULT ''"],
    ['clinic_name', "TEXT DEFAULT ''"],
    ['clinic_address', "TEXT DEFAULT ''"],
    ['clinic_timings', "TEXT DEFAULT ''"],
    ['clinic_maps_url', "TEXT DEFAULT ''"],
    ['clinic_lat', 'DOUBLE PRECISION'],
    ['clinic_lng', 'DOUBLE PRECISION'],
    ['google_place_id', "TEXT DEFAULT ''"],
    ['google_maps_uri', "TEXT DEFAULT ''"],
    ['google_profile_linked', 'BOOLEAN NOT NULL DEFAULT FALSE'],
    ['medical_stream', "TEXT DEFAULT ''"],
    ['hpr_id', "TEXT DEFAULT ''"],
    ['verification_meta', "JSONB DEFAULT '{}'::jsonb"],
    ['phone_verified', 'BOOLEAN NOT NULL DEFAULT FALSE'],
    ['google_sub', 'TEXT'],
    ['picture_url', "TEXT DEFAULT ''"],
    ['abdm_hpr_verified', 'BOOLEAN NOT NULL DEFAULT FALSE'],
    ['abdm_hpr_verified_at', 'TIMESTAMPTZ'],
    ['abha_number', "TEXT DEFAULT ''"],
    ['abha_address', "TEXT DEFAULT ''"],
    ['abha_verified', 'BOOLEAN NOT NULL DEFAULT FALSE'],
    ['abha_link_meta', "JSONB DEFAULT '{}'::jsonb"],
  ];
  for (const [col, typ] of userCols) {
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ${col} ${typ}`);
  }
  await query(`CREATE UNIQUE INDEX IF NOT EXISTS users_username_uq ON users (lower(username)) WHERE username IS NOT NULL AND username <> ''`);
  await query(`CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub_uq ON users (google_sub) WHERE google_sub IS NOT NULL AND google_sub <> ''`);
  await query(`CREATE INDEX IF NOT EXISTS phone_otps_phone_idx ON phone_otps (phone_e164, last_sent_at DESC)`);
  await query(`CREATE INDEX IF NOT EXISTS users_phone_digits_idx ON users ((regexp_replace(COALESCE(phone,''), '\\D', '', 'g')))`);

  // Email is optional at registration — keep uniqueness only when present
  try {
    await query(`ALTER TABLE users ALTER COLUMN email DROP NOT NULL`);
  } catch (_) {}
  try {
    await query(`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_key`);
  } catch (_) {}
  await query(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_uq
    ON users (lower(email))
    WHERE email IS NOT NULL AND btrim(email) <> ''
  `);

  // Idempotent appointment extensions
  const apptCols = [
    ['patient_user_id', 'TEXT'],
    ['doctor_user_id', 'TEXT'],
    ['booking_ref', 'TEXT'],
    ['consent_id', 'TEXT'],
    ['patient_refund_upi', "TEXT DEFAULT ''"],
    ['rejection_reason', "TEXT DEFAULT ''"],
    ['delay_minutes', 'INT NOT NULL DEFAULT 0'],
    ['delay_note', "TEXT DEFAULT ''"],
    ['meet_released_at', 'TIMESTAMPTZ'],
    ['cashfree_order_id', 'TEXT'],
    ['cashfree_order_note', "TEXT DEFAULT ''"],
    ['cf_payment_id', "TEXT DEFAULT ''"],
    ['payment_provider', "TEXT DEFAULT ''"],
    ['reschedule_requested_at', 'TIMESTAMPTZ'],
    ['requested_date', 'DATE'],
    ['requested_time', 'TEXT'],
    ['reschedule_status', "TEXT DEFAULT ''"],
    ['reschedule_window', "TEXT DEFAULT ''"],
    ['refund_eligible', 'BOOLEAN'],
    ['join_token', 'TEXT'],
    ['jitsi_room', 'TEXT'],
    ['telemedicine_consent_at', 'TIMESTAMPTZ'],
  ];
  for (const [col, typ] of apptCols) {
    await query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS ${col} ${typ}`);
  }
  await query(`CREATE UNIQUE INDEX IF NOT EXISTS appointments_join_token_uq ON appointments (join_token) WHERE join_token IS NOT NULL`);
  await query(`ALTER TABLE doctor_payouts ADD COLUMN IF NOT EXISTS cashfree_order_note TEXT DEFAULT ''`);

  // Doctor personal medicine inventory + letterhead JSON
  await query(`
    CREATE TABLE IF NOT EXISTS doctor_medicines (
      id TEXT PRIMARY KEY,
      doctor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      brand_name TEXT NOT NULL,
      generic_name TEXT DEFAULT '',
      strength TEXT DEFAULT '',
      form TEXT DEFAULT 'Tab',
      default_dosage TEXT DEFAULT '',
      default_timing TEXT DEFAULT '',
      default_instructions TEXT DEFAULT '',
      usage_count INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await query(`CREATE INDEX IF NOT EXISTS doctor_medicines_doctor_idx ON doctor_medicines (doctor_id, usage_count DESC)`);
  await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS letterhead JSONB DEFAULT '{}'::jsonb`);
  // Doctor payout destination (UPI / bank)
  const payoutUserCols = [
    ['payout_method', "TEXT DEFAULT 'upi'"],
    ['account_holder_name', "TEXT DEFAULT ''"],
    ['bank_account_number', "TEXT DEFAULT ''"],
    ['ifsc_code', "TEXT DEFAULT ''"],
    ['pan_number', "TEXT DEFAULT ''"],
  ];
  for (const [col, typ] of payoutUserCols) {
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ${col} ${typ}`);
  }
  // Welcome kit + doctor rejection reason (approval uses verification_status)
  const welcomeCols = [
    ['doctor_rejection_reason', "TEXT DEFAULT ''"],
    ['welcome_kit_status', "TEXT DEFAULT 'not_generated'"],
    ['welcome_kit_delivered_at', 'TIMESTAMPTZ'],
    ['welcome_kit_notes', "TEXT DEFAULT ''"],
    ['welcome_kit_share_token', 'TEXT'],
  ];
  for (const [col, typ] of welcomeCols) {
    await query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ${col} ${typ}`);
  }
  await query(`CREATE UNIQUE INDEX IF NOT EXISTS users_welcome_kit_token_uq ON users (welcome_kit_share_token) WHERE welcome_kit_share_token IS NOT NULL AND welcome_kit_share_token <> ''`);
  // Google Places monthly free-tier circuit breaker counters
  await query(`
    CREATE TABLE IF NOT EXISTS google_places_usage (
      month_key TEXT PRIMARY KEY,
      text_search_count INT NOT NULL DEFAULT 0,
      place_details_count INT NOT NULL DEFAULT 0,
      photo_media_count INT NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  // Per-appointment financial snapshot (immutable after Cashfree settle)
  const feeApptCols = [
    ['gross_amount', 'NUMERIC(12,2)'],
    ['platform_fee_percent', 'NUMERIC(6,2)'],
    ['platform_fee_amount', 'NUMERIC(12,2)'],
    ['doctor_net_amount', 'NUMERIC(12,2)'],
    ['payout_status', "TEXT DEFAULT 'not_applicable'"],
    ['payout_utr', "TEXT DEFAULT ''"],
    ['settled_at', 'TIMESTAMPTZ'],
  ];
  for (const [col, typ] of feeApptCols) {
    await query(`ALTER TABLE appointments ADD COLUMN IF NOT EXISTS ${col} ${typ}`);
  }
  await query(`ALTER TABLE doctor_payouts ADD COLUMN IF NOT EXISTS platform_fee_percent NUMERIC(6,2) DEFAULT 15`);
  try {
    await query(`ALTER TABLE doctor_payouts DROP CONSTRAINT IF EXISTS doctor_payouts_status_check`);
  } catch (_) {}
  await query(`UPDATE doctor_payouts SET status='settled' WHERE status='paid'`);
  try {
    await query(`
      ALTER TABLE doctor_payouts
      ADD CONSTRAINT doctor_payouts_status_check
      CHECK (status IN ('pending','processing','settled','refunded','not_applicable','paid'))
    `);
  } catch (_) {}
  if (!mem.doctor_medicines) mem.doctor_medicines = [];
  await query(`CREATE INDEX IF NOT EXISTS appointments_cashfree_order_idx ON appointments (cashfree_order_id) WHERE cashfree_order_id IS NOT NULL`);
  await query(`CREATE INDEX IF NOT EXISTS doctor_payouts_doctor_status_idx ON doctor_payouts (doctor_id, status)`);
  await query(`CREATE INDEX IF NOT EXISTS appointments_payout_status_idx ON appointments (payout_status) WHERE payout_status IS NOT NULL`);
  // Migrate checked_in_at from TEXT → TIMESTAMPTZ if needed (best-effort)
  try {
    await query(`
      DO $$ BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name='appointments' AND column_name='checked_in_at' AND data_type='text'
        ) THEN
          ALTER TABLE appointments ADD COLUMN IF NOT EXISTS checked_in_at_ts TIMESTAMPTZ;
          UPDATE appointments SET checked_in_at_ts = NULLIF(checked_in_at,'')::timestamptz WHERE checked_in_at_ts IS NULL;
          ALTER TABLE appointments DROP COLUMN checked_in_at;
          ALTER TABLE appointments RENAME COLUMN checked_in_at_ts TO checked_in_at;
        END IF;
      EXCEPTION WHEN OTHERS THEN NULL;
      END $$;
    `);
  } catch (_) {}

  await query(`CREATE UNIQUE INDEX IF NOT EXISTS appointments_booking_ref_uq ON appointments (booking_ref) WHERE booking_ref IS NOT NULL`);
}

function maskBankAccount(num) {
  const digits = String(num || '').replace(/\s+/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return `XXXX${digits}`;
  return `${'X'.repeat(Math.max(6, digits.length - 4))}${digits.slice(-4)}`;
}

function normalizePayoutStatus(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'paid') return 'settled';
  if (['pending', 'processing', 'settled', 'refunded', 'not_applicable'].includes(s)) return s;
  return s || 'not_applicable';
}

function payoutDestination(u, { reveal = false } = {}) {
  const method = String(u.payout_method || (u.upi_id ? 'upi' : '') || 'upi').toLowerCase() === 'bank' ? 'bank' : 'upi';
  const accountFull = u.bank_account_number || '';
  return {
    payoutMethod: method,
    upiId: u.upi_id || '',
    accountHolderName: u.account_holder_name || '',
    bankAccountNumber: reveal ? accountFull : maskBankAccount(accountFull),
    bankAccountMasked: maskBankAccount(accountFull),
    ifscCode: u.ifsc_code || '',
    panNumber: reveal ? (u.pan_number || '') : (u.pan_number ? `${String(u.pan_number).slice(0, 2)}XXXXXX${String(u.pan_number).slice(-2)}` : ''),
    payoutReady: method === 'upi'
      ? !!(u.upi_id && String(u.upi_id).includes('@'))
      : !!(u.account_holder_name && accountFull && u.ifsc_code && String(u.ifsc_code).length >= 11),
  };
}

function publicUser(u, opts = {}) {
  if (!u) return null;
  const reveal = !!opts.revealPayout;
  const payout = payoutDestination(u, { reveal });
  return {
    id: u.id,
    email: u.email,
    username: u.username || null,
    name: u.name,
    role: u.role,
    phone: u.phone || '',
    pictureUrl: u.picture_url || '',
    googleLinked: !!(u.google_sub),
    qualification: u.qualification || '',
    specialization: u.specialization || '',
    registrationNumber: u.registration_number || '',
    registrationCouncil: u.registration_council || '',
    registrationYear: u.registration_year || null,
    verificationStatus: u.verification_status || (u.role === 'doctor' ? 'pending' : 'approved'),
    verifiedAt: u.verified_at || null,
    isSelfCoordinator: u.is_self_coordinator !== false,
    upiId: u.upi_id || '',
    upiQrUrl: u.upi_qr_url || '',
    onlineFee: u.online_fee != null ? Number(u.online_fee) : 500,
    clinicFee: u.in_clinic_fee != null ? Number(u.in_clinic_fee) : 400,
    inClinicFee: u.in_clinic_fee != null ? Number(u.in_clinic_fee) : 400,
    defaultMeetUrl: u.default_meet_url || '',
    clinicName: u.clinic_name || '',
    clinicAddress: u.clinic_address || '',
    clinicTimings: u.clinic_timings || '',
    clinicMapsUrl: u.clinic_maps_url || '',
    clinicLat: u.clinic_lat != null ? Number(u.clinic_lat) : null,
    clinicLng: u.clinic_lng != null ? Number(u.clinic_lng) : null,
    googlePlaceId: u.google_place_id || '',
    googleMapsUri: u.google_maps_uri || '',
    googleProfileLinked: !!u.google_profile_linked,
    medicalStream: u.medical_stream || '',
    hprId: u.hpr_id || '',
    certificateUrls: Array.isArray(u.certificate_urls) ? u.certificate_urls : (u.certificate_urls || []),
    verificationMeta: u.verification_meta && typeof u.verification_meta === 'object' ? u.verification_meta : {},
    phoneVerified: !!u.phone_verified,
    abdmHprVerified: !!u.abdm_hpr_verified,
    abdmHprVerifiedAt: u.abdm_hpr_verified_at || null,
    abhaNumber: u.abha_number || '',
    abhaAddress: u.abha_address || '',
    abhaVerified: !!u.abha_verified,
    abhaLinkMeta: u.abha_link_meta && typeof u.abha_link_meta === 'object' ? u.abha_link_meta : {},
    letterhead: u.letterhead && typeof u.letterhead === 'object' ? u.letterhead : {},
    payoutMethod: payout.payoutMethod,
    accountHolderName: payout.accountHolderName,
    bankAccountNumber: payout.bankAccountNumber,
    bankAccountMasked: payout.bankAccountMasked,
    ifscCode: payout.ifscCode,
    panNumber: payout.panNumber,
    payoutReady: payout.payoutReady,
    feeReady: Number(u.online_fee) > 0,
    approvalStatus: u.verification_status || (u.role === 'doctor' ? 'pending' : 'approved'),
    rejectionReason: u.doctor_rejection_reason || '',
    welcomeKitStatus: u.welcome_kit_status || 'not_generated',
    welcomeKitDeliveredAt: u.welcome_kit_delivered_at || null,
    welcomeKitNotes: u.welcome_kit_notes || '',
    createdAt: u.created_at || null,
  };
}

function doctorProfilePath(username) {
  const u = String(username || '').replace(/^@/, '').trim();
  return u ? `/d/${encodeURIComponent(u)}` : '/patient/';
}

function doctorPublicBookingUrl(username) {
  const { FRONTEND_ORIGIN } = require('./config');
  const origin = String(FRONTEND_ORIGIN || 'https://lavkare.in').replace(/\/$/, '');
  const u = String(username || '').replace(/^@/, '').trim();
  return u ? `${origin}/d/${encodeURIComponent(u)}` : `${origin}/patient/`;
}

function newWelcomeKitToken() {
  return require('crypto').randomBytes(24).toString('hex');
}

function publicDoctorCard(u, opts = {}) {
  const base = publicUser(u, opts);
  const meta = base.verificationMeta || {};
  const approvalStatus = base.verificationStatus || 'pending';
  const welcomeStatus = u.welcome_kit_status || 'not_generated';
  return {
    id: base.id,
    username: base.username,
    name: base.name,
    qualification: base.qualification,
    specialization: base.specialization,
    registrationNumber: base.registrationNumber,
    registrationCouncil: base.registrationCouncil,
    registrationYear: base.registrationYear,
    verificationStatus: approvalStatus,
    approvalStatus,
    approvedAt: base.verifiedAt,
    approvedBy: u.verified_by || null,
    rejectionReason: u.doctor_rejection_reason || '',
    onlineFee: base.onlineFee,
    clinicFee: base.clinicFee,
    inClinicFee: base.inClinicFee,
    feeReady: base.feeReady,
    upiId: base.upiId,
    upiQrUrl: base.upiQrUrl,
    payoutMethod: base.payoutMethod,
    payoutReady: base.payoutReady,
    accountHolderName: base.accountHolderName,
    bankAccountMasked: base.bankAccountMasked,
    ifscCode: opts.revealPayout ? base.ifscCode : (base.ifscCode || ''),
    phone: base.phone,
    phoneVerified: base.phoneVerified,
    clinicName: base.clinicName,
    clinicAddress: base.clinicAddress,
    clinicTimings: base.clinicTimings,
    clinicMapsUrl: base.clinicMapsUrl,
    clinicLat: base.clinicLat,
    clinicLng: base.clinicLng,
    googlePlaceId: base.googlePlaceId,
    googleMapsUri: base.googleMapsUri,
    googleProfileLinked: base.googleProfileLinked,
    medicalStream: base.medicalStream,
    hprId: base.hprId,
    certificateUrls: base.certificateUrls,
    verificationMeta: meta,
    verificationBadges: meta.badges || [],
    lookupUrl: meta.lookup_url || '',
    profilePath: doctorProfilePath(base.username),
    profileUrl: doctorPublicBookingUrl(base.username),
    welcomeKitStatus: welcomeStatus,
    welcomeKitDeliveredAt: u.welcome_kit_delivered_at || null,
    welcomeKitNotes: u.welcome_kit_notes || '',
    welcomeKitShareToken: opts.includeWelcomeToken ? (u.welcome_kit_share_token || '') : undefined,
    welcomeKitSharePath: (opts.includeWelcomeToken && u.welcome_kit_share_token)
      ? `/welcome-kit/${u.welcome_kit_share_token}`
      : undefined,
    createdAt: base.createdAt,
  };
}

function mapApptRow(r, opts = {}) {
  if (!r) return null;
  const role = opts.viewerRole || null;
  const meetReleased = !!r.meet_released_at;
  const paid = r.payment_status === 'verified' || r.payment_status === 'verified_refund_due';
  let meetLink = r.meet_link || '';
  // Patients only see Meet after verified payment AND coordinator/doctor release
  if (role === 'patient' && !(paid && meetReleased)) {
    meetLink = '';
  }

  const dateStr = typeof r.date === 'string'
    ? r.date.slice(0, 10)
    : r.date?.toISOString?.().slice(0, 10) || r.date;

  const dataExtra = (r.data && typeof r.data === 'object') ? { ...r.data } : {};
  // Never let JSONB override gated Meet / join fields
  delete dataExtra.meetLink;
  delete dataExtra.meetReleasedAt;
  delete dataExtra.meetAvailable;
  delete dataExtra.paymentStatus;
  delete dataExtra.joinToken;
  delete dataExtra.jitsiRoom;
  const joinToken = r.join_token || '';
  const jitsiRoom = r.jitsi_room || '';
  const joinPath = joinToken ? `/join/${joinToken}` : '';
  // Patients never receive the doctor's permanent Meet URL — only a temporary join path
  const patientSafeMeet = '';
  const staffMeet = meetLink;
  return {
    ...dataExtra,
    id: r.id,
    patientUserId: r.patient_user_id || null,
    doctorUserId: r.doctor_user_id || null,
    bookingRef: r.booking_ref || '',
    consentId: r.consent_id || null,
    telemedicineConsentAt: r.telemedicine_consent_at || null,
    joinToken: role === 'patient' || role === 'doctor' || role === 'coordinator' ? joinToken : '',
    joinPath,
    jitsiRoom: (role === 'doctor' || role === 'coordinator' || (role === 'patient' && paid)) ? jitsiRoom : '',
    patientName: r.patient_name,
    patientPhone: dataExtra.patientPhone || dataExtra.phone || '',
    age: r.age,
    gender: r.gender,
    weight: r.weight != null ? Number(r.weight) : 0,
    chiefComplaint: r.chief_complaint,
    date: dateStr,
    time: r.time,
    mode: r.mode,
    status: r.status,
    paymentStatus: r.payment_status,
    feeAmount: r.fee_amount != null ? Number(r.fee_amount) : 0,
    grossAmount: r.gross_amount != null ? Number(r.gross_amount) : (r.fee_amount != null ? Number(r.fee_amount) : 0),
    platformFeePercent: r.platform_fee_percent != null ? Number(r.platform_fee_percent) : null,
    platformFeeAmount: r.platform_fee_amount != null ? Number(r.platform_fee_amount) : null,
    doctorNetAmount: r.doctor_net_amount != null ? Number(r.doctor_net_amount) : null,
    payoutStatus: normalizePayoutStatus(r.payout_status || 'not_applicable'),
    payoutUtr: r.payout_utr || '',
    settledAt: r.settled_at || null,
    utrNumber: r.utr_number || '',
    paymentScreenshotUrl: r.payment_screenshot_url || '',
    patientRefundUpi: r.patient_refund_upi || '',
    rejectionReason: r.rejection_reason || '',
    checkedInStatus: r.checked_in_status || 'not_arrived',
    checkedInAt: r.checked_in_at || null,
    delayMinutes: r.delay_minutes != null ? Number(r.delay_minutes) : 0,
    delayNote: r.delay_note || '',
    meetLink: role === 'patient' ? patientSafeMeet : staffMeet,
    googleMeetUrl: role === 'patient'
      ? (paid && meetReleased && meetLink ? '' : '') // never leak permanent Meet URL to patients
      : staffMeet,
    meetReleasedAt: r.meet_released_at || null,
    meetAvailable: !!(paid && joinToken && ['confirmed', 'checked_in', 'in_consultation'].includes(String(r.status || ''))),
    hasGoogleMeetFallback: !!(paid && meetReleased && (r.meet_link || '')),
    hasReports: !!r.has_reports,
    labs: r.labs || [],
    reportNote: r.report_note || '',
    cashfreeOrderId: r.cashfree_order_id || '',
    cashfreeOrderNote: r.cashfree_order_note || '',
    cfPaymentId: r.cf_payment_id || '',
    paymentProvider: r.payment_provider || '',
    rescheduleRequestedAt: r.reschedule_requested_at || null,
    requestedDate: r.requested_date
      ? (typeof r.requested_date === 'string' ? r.requested_date.slice(0, 10) : r.requested_date?.toISOString?.().slice(0, 10))
      : null,
    requestedTime: r.requested_time || '',
    requestedSlot: (r.requested_date || r.requested_time)
      ? {
          date: r.requested_date
            ? (typeof r.requested_date === 'string' ? r.requested_date.slice(0, 10) : r.requested_date?.toISOString?.().slice(0, 10))
            : null,
          time: r.requested_time || '',
        }
      : null,
    rescheduleStatus: r.reschedule_status || '',
    rescheduleWindow: r.reschedule_window || '',
    refundEligible: r.refund_eligible == null ? null : !!r.refund_eligible,
  };
}

function mapReqRow(r) {
  return {
    id: r.id,
    patientName: r.patient_name,
    age: r.age,
    gender: r.gender,
    phone: r.phone,
    mode: r.mode,
    preferredDate: typeof r.preferred_date === 'string'
      ? r.preferred_date.slice(0, 10)
      : r.preferred_date?.toISOString?.().slice(0, 10) || r.preferred_date,
    preferredTime: r.preferred_time,
    paymentNote: r.payment_note,
    reportStatus: r.report_status,
    reportsMeta: r.reports_meta,
    status: r.status,
    ...(r.data || {}),
  };
}

async function seedUsersCommon(upsert) {
  const demos = [
    {
      email: 'doctor@lavkare.in', password: 'demo123', name: 'Dr. Ananya Mehra', role: 'doctor',
      username: 'dr.ananya', phone: '+91 9810000001', qualification: 'MBBS, MD (Medicine)',
      specialization: 'General Physician', registration_number: 'DMC-28491',
      registration_council: 'Delhi Medical Council', registration_year: 2014,
      verification_status: 'approved', is_self_coordinator: true,
      upi_id: 'drmehra@okaxis', online_fee: 500, in_clinic_fee: 400,
      default_meet_url: 'https://meet.google.com/lav-kare-demo',
    },
    {
      email: 'coordinator@lavkare.in', password: 'demo123', name: 'Riya Coordinator', role: 'coordinator',
      username: 'riya.co', phone: '+91 9810000002', verification_status: 'approved',
    },
    {
      email: 'patient@lavkare.in', password: 'demo123', name: 'Priya Sharma', role: 'patient',
      username: 'priya.patient', phone: '+91 9810000003', verification_status: 'approved',
    },
  ];
  for (const d of demos) {
    const hash = await bcrypt.hash(d.password, 10);
    await upsert({ ...d, id: uid('user'), password_hash: hash });
  }
}

async function seedMemory() {
  if (mem.users.length) return;
  await seedUsersCommon(async (u) => {
    if (!mem.users.find((x) => x.email === u.email)) {
      mem.users.push({
        ...u,
        certificate_urls: [],
        upi_qr_url: '',
        created_at: new Date().toISOString(),
        verified_at: u.verification_status === 'approved' ? new Date().toISOString() : null,
      });
    }
  });
  const doctor = mem.users.find((u) => u.role === 'doctor');
  const coord = mem.users.find((u) => u.role === 'coordinator');
  const patient = mem.users.find((u) => u.role === 'patient');
  mem.doctor_coordinators.push({
    id: uid('dc'),
    doctor_user_id: doctor.id,
    coordinator_user_id: coord.id,
    status: 'approved',
    created_at: new Date().toISOString(),
  });
  mem.clinic_state = {
    doctorName: doctor.name,
    doctorId: doctor.id,
    doctorStatus: 'available',
    slotCapacity: 15,
    consultationFees: { online: 500, inClinic: 400 },
    upi: { id: doctor.upi_id, qrCodeDataUrl: '' },
    notification: null,
    updatedAt: Date.now(),
  };
  const t = todayISO();
  mem.appointments = [
    {
      id: 'apt-1',
      patient_user_id: patient.id,
      doctor_user_id: doctor.id,
      booking_ref: 'LK-100001',
      patient_name: 'Kiran Singh', age: 37, gender: 'M', weight: 74,
      chief_complaint: 'Fever, cough', date: t, time: '10:30', mode: 'In-Clinic',
      status: 'confirmed', payment_status: 'under_verification', fee_amount: 400,
      utr_number: '893457120999', payment_screenshot_url: '', patient_refund_upi: '',
      meet_link: '', meet_released_at: null, checked_in_status: 'waiting_room',
      checked_in_at: new Date().toISOString(), delay_minutes: 0, delay_note: '',
      has_reports: false, labs: [], report_note: '', consent_id: null, rejection_reason: '',
    },
    {
      id: 'apt-2',
      patient_user_id: patient.id,
      doctor_user_id: doctor.id,
      booking_ref: 'LK-100002',
      patient_name: 'Pooja Nair', age: 29, gender: 'F', weight: 57,
      chief_complaint: 'Migraine follow-up', date: t, time: '14:00', mode: 'Online Video',
      status: 'confirmed', payment_status: 'verified', fee_amount: 500,
      utr_number: '992176345002', payment_screenshot_url: '', patient_refund_upi: '',
      meet_link: doctor.default_meet_url, meet_released_at: null,
      checked_in_status: 'not_arrived', checked_in_at: null, delay_minutes: 0, delay_note: '',
      has_reports: false, labs: [], report_note: '', consent_id: null, rejection_reason: '',
    },
    {
      id: 'apt-3',
      patient_user_id: patient.id,
      doctor_user_id: doctor.id,
      booking_ref: 'LK-100003',
      patient_name: 'Rakesh Tiwari', age: 46, gender: 'M', weight: 82,
      chief_complaint: 'BP review', date: t, time: '11:30', mode: 'In-Clinic',
      status: 'under_verification', payment_status: 'under_verification', fee_amount: 400,
      utr_number: '731009254220', payment_screenshot_url: '', patient_refund_upi: '',
      meet_link: '', meet_released_at: null, checked_in_status: 'not_arrived',
      checked_in_at: null, delay_minutes: 0, delay_note: '',
      has_reports: false, labs: [], report_note: '', consent_id: null, rejection_reason: '',
    },
  ];
  mem.booking_requests = [];
}

async function seedPostgres() {
  const existing = await query('SELECT id FROM users LIMIT 1');
  if (!existing.rows.length) {
    await seedUsersCommon(async (u) => {
      await query(
        `INSERT INTO users (
          id, email, password_hash, name, role, username, phone, qualification, specialization,
          registration_number, registration_council, registration_year, verification_status,
          verified_at, is_self_coordinator, upi_id, online_fee, in_clinic_fee, default_meet_url, certificate_urls
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'[]'::jsonb)
         ON CONFLICT (email) DO NOTHING`,
        [
          u.id, u.email, u.password_hash, u.name, u.role, u.username || null, u.phone || null,
          u.qualification || null, u.specialization || null, u.registration_number || null,
          u.registration_council || null, u.registration_year || null,
          u.verification_status || 'pending',
          u.verification_status === 'approved' ? new Date().toISOString() : null,
          u.is_self_coordinator !== false, u.upi_id || '', u.online_fee || 500, u.in_clinic_fee || 400,
          u.default_meet_url || '',
        ]
      );
    });
  } else {
    // Ensure demo usernames exist on upgrades
    await query(`UPDATE users SET username = COALESCE(username, split_part(email,'@',1)),
      verification_status = COALESCE(NULLIF(verification_status,''), CASE WHEN role='doctor' THEN 'pending' ELSE 'approved' END)
      WHERE username IS NULL OR verification_status IS NULL`);
  }

  const doctor = await findUserByEmail('doctor@lavkare.in');
  const coord = await findUserByEmail('coordinator@lavkare.in');
  if (doctor && coord) {
    const link = await query(
      `SELECT id FROM doctor_coordinators WHERE doctor_user_id=$1 AND coordinator_user_id=$2`,
      [doctor.id, coord.id]
    );
    if (!link.rows.length) {
      await query(
        `INSERT INTO doctor_coordinators (id, doctor_user_id, coordinator_user_id, status)
         VALUES ($1,$2,$3,'approved') ON CONFLICT DO NOTHING`,
        [uid('dc'), doctor.id, coord.id]
      );
    }
    // Mark seed doctor approved + fees if blank
    await query(
      `UPDATE users SET verification_status='approved',
        verified_at=COALESCE(verified_at, NOW()),
        registration_number=COALESCE(NULLIF(registration_number,''),'DMC-28491'),
        registration_council=COALESCE(NULLIF(registration_council,''),'Delhi Medical Council'),
        qualification=COALESCE(NULLIF(qualification,''),'MBBS, MD (Medicine)'),
        specialization=COALESCE(NULLIF(specialization,''),'General Physician'),
        upi_id=COALESCE(NULLIF(upi_id,''),'drmehra@okaxis'),
        default_meet_url=COALESCE(NULLIF(default_meet_url,''),'https://meet.google.com/lav-kare-demo'),
        username=COALESCE(username,'dr.ananya')
       WHERE id=$1`,
      [doctor.id]
    );
  }

  const cs = await query('SELECT id FROM clinic_state WHERE id = 1');
  if (!cs.rows.length) {
    await query(
      `INSERT INTO clinic_state (id, doctor_name, doctor_id, doctor_status, slot_capacity, online_fee, in_clinic_fee, upi_id, payload)
       VALUES (1, $1, $2, 'available', 15, 500, 400, $3, $4::jsonb)`,
      [doctor?.name || 'Dr. Ananya Mehra', doctor?.id || 'LK-DOC', doctor?.upi_id || 'drmehra@okaxis', JSON.stringify({})]
    );
  }

  const ap = await query('SELECT id FROM appointments LIMIT 1');
  if (!ap.rows.length && doctor && (await findUserByEmail('patient@lavkare.in'))) {
    const patient = await findUserByEmail('patient@lavkare.in');
    const t = todayISO();
    const seeds = [
      {
        id: 'apt-1', patientName: 'Kiran Singh', age: 37, gender: 'M', weight: 74,
        chiefComplaint: 'Fever, cough', date: t, time: '10:30', mode: 'In-Clinic',
        status: 'confirmed', paymentStatus: 'under_verification', feeAmount: 400,
        utrNumber: '893457120999', bookingRef: 'LK-100001',
      },
      {
        id: 'apt-2', patientName: 'Pooja Nair', age: 29, gender: 'F', weight: 57,
        chiefComplaint: 'Migraine follow-up', date: t, time: '14:00', mode: 'Online Video',
        status: 'confirmed', paymentStatus: 'verified', feeAmount: 500,
        utrNumber: '992176345002', bookingRef: 'LK-100002',
        meetLink: doctor.default_meet_url || 'https://meet.google.com/lav-kare-demo',
      },
      {
        id: 'apt-3', patientName: 'Rakesh Tiwari', age: 46, gender: 'M', weight: 82,
        chiefComplaint: 'BP review', date: t, time: '11:30', mode: 'In-Clinic',
        status: 'under_verification', paymentStatus: 'under_verification', feeAmount: 400,
        utrNumber: '731009254220', bookingRef: 'LK-100003',
      },
    ];
    for (const a of seeds) {
      await insertAppointmentPg({
        ...a,
        patientUserId: patient.id,
        doctorUserId: doctor.id,
      });
    }
  }
}

async function findUserByEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  if (!e) return null;
  if (usingMemory) return mem.users.find((u) => String(u.email || '').toLowerCase() === e) || null;
  const res = await query('SELECT * FROM users WHERE email IS NOT NULL AND lower(email) = lower($1) LIMIT 1', [e]);
  return res.rows[0] || null;
}

async function findUserByGoogleSub(googleSub) {
  const sub = String(googleSub || '').trim();
  if (!sub) return null;
  if (usingMemory) return mem.users.find((u) => String(u.google_sub || '') === sub) || null;
  const res = await query('SELECT * FROM users WHERE google_sub = $1 LIMIT 1', [sub]);
  return res.rows[0] || null;
}

/** Resolve login identifier: email, @username, or Indian mobile. */
async function findUserByLogin(identifier) {
  const raw = String(identifier || '').trim();
  if (!raw) return null;
  if (raw.includes('@') && raw.includes('.')) {
    const byEmail = await findUserByEmail(raw);
    if (byEmail) return byEmail;
  }
  const byUser = await findUserByUsername(raw);
  if (byUser) return byUser;
  const { normalizeIndianPhone } = require('./phone');
  const phone = normalizeIndianPhone(raw);
  if (phone) {
    const byPhone = await findUserByPhone(phone);
    if (byPhone) return byPhone;
  }
  // Fallback: treat as email even without a TLD (legacy)
  return findUserByEmail(raw);
}

async function createUser(input) {
  const { normalizeUsername, isValidUsername } = require('./username');
  const emailRaw = String(input.email || '').trim().toLowerCase();
  const email = emailRaw || null;
  const password = String(input.password || '');
  const name = String(input.name || '').trim();
  const role = String(input.role || 'patient');
  const earlyGoogleSub = String(input.googleSub || input.google_sub || '').trim();
  if (!name) {
    const err = new Error('Name is required');
    err.status = 400;
    throw err;
  }
  if (!earlyGoogleSub && (!password || password.length < 6)) {
    const err = new Error('Name and password (min 6 chars) are required');
    err.status = 400;
    throw err;
  }
  if (earlyGoogleSub && !email) {
    const err = new Error('Google account email is required');
    err.status = 400;
    throw err;
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    const err = new Error('Enter a valid email address or leave email blank');
    err.status = 400;
    throw err;
  }
  // Public self-signup is patient/doctor only. Coordinators are seeded or provisioned offline.
  if (!['patient', 'doctor'].includes(role)) {
    const err = new Error('Invalid role — public registration allows patient or doctor only');
    err.status = 400;
    throw err;
  }
  if (email && await findUserByEmail(email)) {
    const err = new Error('Email already registered');
    err.status = 409;
    throw err;
  }
  const providedUsername = String(input.username || '').trim();
  let username = normalizeUsername(providedUsername);
  const usernameWasProvided = !!providedUsername;
  if (!username) {
    const fromEmail = email ? email.split('@')[0] : '';
    username = normalizeUsername(fromEmail || name) || uid('u').slice(0, 12);
  }
  if (!isValidUsername(username)) {
    const err = new Error('Username must be 3–32 chars: lowercase letters, numbers, . and _ only');
    err.status = 400;
    throw err;
  }
  if (await findUserByUsername(username)) {
    if (usernameWasProvided) {
      const err = new Error('Username already taken — please choose another');
      err.status = 409;
      throw err;
    }
    // Auto-derived from email when blank: find a free suffix without silent rename of user choice
    let found = false;
    for (let i = 1; i <= 99; i += 1) {
      const candidate = `${username.slice(0, 28)}${i}`;
      if (!(await findUserByUsername(candidate))) {
        username = candidate;
        found = true;
        break;
      }
    }
    if (!found) {
      const err = new Error('Username already taken — please choose another');
      err.status = 409;
      throw err;
    }
  }
  if (role === 'doctor') {
    if (!String(input.registrationNumber || '').trim()) {
      const err = new Error('Registration number is required for doctors');
      err.status = 400;
      throw err;
    }
    if (!String(input.qualification || '').trim()) {
      const err = new Error('Qualification is required for doctors');
      err.status = 400;
      throw err;
    }
    if (!String(input.specialization || '').trim()) {
      const err = new Error('Specialization is required for doctors');
      err.status = 400;
      throw err;
    }
    const certs = input.certificateUrls || input.certificate_urls || [];
    if (!Array.isArray(certs) || !certs.length) {
      const err = new Error('Registration certificate upload is required for doctors');
      err.status = 400;
      throw err;
    }
  }
  const { normalizeIndianPhone } = require('./phone');
  const googleSub = String(input.googleSub || input.google_sub || '').trim() || null;
  const passwordRaw = password || (googleSub ? crypto.randomBytes(32).toString('hex') : '');
  if (!passwordRaw || String(passwordRaw).length < 6) {
    const err = new Error('Password must be at least 6 characters');
    err.status = 400;
    throw err;
  }
  const password_hash = await bcrypt.hash(passwordRaw, 10);
  const verification_status = role === 'doctor' ? 'pending' : 'approved';
  const certificate_urls = Array.isArray(input.certificateUrls)
    ? input.certificateUrls
    : (Array.isArray(input.certificate_urls) ? input.certificate_urls : []);
  const phoneNorm = normalizeIndianPhone(input.phone) || '';
  // Google Sign-In may create the account first; phone can be collected once afterward (no OTP).
  if (!phoneNorm && !googleSub) {
    const err = new Error('Mobile number is required');
    err.status = 400;
    throw err;
  }
  if (input.phone && !phoneNorm && !normalizeIndianPhone(input.phone)) {
    const err = new Error('Enter a valid Indian mobile number (10 digits, starting with 6–9)');
    err.status = 400;
    throw err;
  }
  const phone_verified = !!input.phoneVerified;
  const row = {
    id: uid('user'),
    email,
    password_hash,
    name,
    role,
    username,
    phone: phoneNorm || '',
    phone_verified,
    google_sub: googleSub,
    picture_url: String(input.pictureUrl || input.picture || '').trim(),
    qualification: input.qualification || '',
    specialization: input.specialization || '',
    registration_number: input.registrationNumber || '',
    registration_council: input.registrationCouncil || '',
    registration_year: input.registrationYear ? Number(input.registrationYear) : null,
    medical_stream: input.medicalStream || input.medical_stream || '',
    hpr_id: String(input.hprId || input.hpr_id || '').replace(/\D/g, '').slice(0, 14),
    verification_meta: input.verificationMeta || {},
    verification_status,
    verified_at: verification_status === 'approved' ? new Date().toISOString() : null,
    verified_by: null,
    certificate_urls,
    is_self_coordinator: true,
    upi_id: '',
    upi_qr_url: '',
    online_fee: 500,
    in_clinic_fee: 400,
    payout_method: 'upi',
    account_holder_name: '',
    bank_account_number: '',
    ifsc_code: '',
    pan_number: '',
    default_meet_url: '',
    clinic_name: input.clinicName || '',
    clinic_address: input.clinicAddress || '',
    clinic_timings: input.clinicTimings || '',
    clinic_maps_url: input.clinicMapsUrl || input.googleMapsUri || '',
    google_place_id: input.googlePlaceId || '',
    google_maps_uri: input.googleMapsUri || '',
    google_profile_linked: !!(input.googleProfileLinked || input.googlePlaceId),
    created_at: new Date().toISOString(),
  };
  if (usingMemory) {
    mem.users.push(row);
    return row;
  }
  await query(
    `INSERT INTO users (
      id, email, password_hash, name, role, username, phone, qualification, specialization,
      registration_number, registration_council, registration_year, verification_status,
      verified_at, is_self_coordinator, upi_id, online_fee, in_clinic_fee, default_meet_url,
      certificate_urls, medical_stream, hpr_id, verification_meta, phone_verified,
      clinic_name, clinic_address, clinic_timings, clinic_maps_url,
      google_place_id, google_maps_uri, google_profile_linked, google_sub, picture_url
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20::jsonb,$21,$22,$23::jsonb,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33)`,
    [
      row.id, row.email, row.password_hash, row.name, row.role, row.username, row.phone || null,
      row.qualification || null, row.specialization || null, row.registration_number || null,
      row.registration_council || null, row.registration_year || null, row.verification_status,
      row.verified_at, row.is_self_coordinator !== false, '', 500, 400, '',
      JSON.stringify(certificate_urls),
      row.medical_stream || '',
      row.hpr_id || '',
      JSON.stringify(row.verification_meta || {}),
      phone_verified,
      row.clinic_name || '',
      row.clinic_address || '',
      row.clinic_timings || '',
      row.clinic_maps_url || '',
      row.google_place_id || '',
      row.google_maps_uri || '',
      !!row.google_profile_linked,
      row.google_sub || null,
      row.picture_url || '',
    ]
  );
  return findUserById(row.id);
}

async function listPendingDoctors() {
  if (usingMemory) {
    return mem.users
      .filter((u) => u.role === 'doctor' && u.verification_status === 'pending')
      .map((u) => publicDoctorCard(u, { revealPayout: true, includeWelcomeToken: true }));
  }
  const res = await query(
    `SELECT * FROM users WHERE role='doctor' AND verification_status='pending' ORDER BY created_at DESC`
  );
  return res.rows.map((u) => publicDoctorCard(u, { revealPayout: true, includeWelcomeToken: true }));
}

async function listApprovedDoctorsForCoordinator() {
  if (usingMemory) {
    return mem.users
      .filter((u) => u.role === 'doctor' && u.verification_status === 'approved')
      .sort((a, b) => String(b.verified_at || b.created_at || '').localeCompare(String(a.verified_at || a.created_at || '')))
      .map((u) => publicDoctorCard(u, { revealPayout: true, includeWelcomeToken: true }));
  }
  const res = await query(
    `SELECT * FROM users WHERE role='doctor' AND verification_status='approved'
     ORDER BY COALESCE(verified_at, created_at) DESC NULLS LAST`
  );
  return res.rows.map((u) => publicDoctorCard(u, { revealPayout: true, includeWelcomeToken: true }));
}

async function findDoctorByWelcomeToken(token) {
  const t = String(token || '').trim();
  if (!t) return null;
  if (usingMemory) {
    return mem.users.find((u) => u.role === 'doctor' && u.welcome_kit_share_token === t) || null;
  }
  const res = await query(
    `SELECT * FROM users WHERE role='doctor' AND welcome_kit_share_token=$1 LIMIT 1`,
    [t]
  );
  return res.rows[0] || null;
}

/**
 * Coordinator approve / reject doctor. On approve, unlock Welcome Kit (ready + share token).
 */
async function setDoctorApproval(doctorId, { status, reason, actor } = {}) {
  const user = await findUserById(doctorId);
  if (!user || user.role !== 'doctor') {
    const err = new Error('Doctor not found');
    err.status = 404;
    throw err;
  }
  const nextStatus = String(status || '').toLowerCase();
  if (!['pending', 'approved', 'rejected'].includes(nextStatus)) {
    const err = new Error('Invalid approval status');
    err.status = 400;
    throw err;
  }
  if (nextStatus === 'rejected' && !String(reason || '').trim()) {
    const err = new Error('Rejection reason is required');
    err.status = 400;
    throw err;
  }

  let token = user.welcome_kit_share_token || '';
  let welcomeStatus = user.welcome_kit_status || 'not_generated';
  if (nextStatus === 'approved') {
    if (!token) token = newWelcomeKitToken();
    if (!welcomeStatus || welcomeStatus === 'not_generated') welcomeStatus = 'ready';
  }

  const patch = {
    verificationStatus: nextStatus,
    verifiedAt: nextStatus === 'approved' ? new Date().toISOString() : null,
    verifiedBy: actor?.id || null,
    doctorRejectionReason: nextStatus === 'rejected' ? String(reason || '').trim() : '',
    welcomeKitStatus: welcomeStatus,
    welcomeKitShareToken: token || null,
  };

  const updated = await updateUser(doctorId, patch, actor);
  await audit(actor, nextStatus === 'approved' ? 'doctor.approve' : 'doctor.reject', {
    doctorId,
    status: nextStatus,
    welcomeKitStatus: welcomeStatus,
  });
  const raw = await findUserById(doctorId);
  return publicDoctorCard(raw, { revealPayout: true, includeWelcomeToken: true });
}

async function updateWelcomeKit(doctorId, patch, actor) {
  const user = await findUserById(doctorId);
  if (!user || user.role !== 'doctor') {
    const err = new Error('Doctor not found');
    err.status = 404;
    throw err;
  }
  if (user.verification_status !== 'approved') {
    const err = new Error('Welcome Kit is only available for approved doctors');
    err.status = 400;
    throw err;
  }
  const allowed = ['ready', 'sent_virtually', 'delivered_in_person', 'both'];
  const status = patch.welcomeKitStatus != null ? String(patch.welcomeKitStatus) : null;
  if (status && !allowed.includes(status)) {
    const err = new Error('Invalid welcome_kit_status');
    err.status = 400;
    throw err;
  }
  let token = user.welcome_kit_share_token || '';
  if (!token) token = newWelcomeKitToken();

  const next = await updateUser(doctorId, {
    welcomeKitStatus: status || user.welcome_kit_status || 'ready',
    welcomeKitNotes: patch.welcomeKitNotes != null ? String(patch.welcomeKitNotes) : undefined,
    welcomeKitDeliveredAt: (status && status !== 'ready')
      ? (patch.welcomeKitDeliveredAt || new Date().toISOString())
      : (patch.welcomeKitDeliveredAt !== undefined ? patch.welcomeKitDeliveredAt : undefined),
    welcomeKitShareToken: token,
  }, actor);

  const raw = await findUserById(doctorId);
  await audit(actor, 'doctor.welcome_kit.update', {
    doctorId,
    welcomeKitStatus: raw.welcome_kit_status,
  });
  return publicDoctorCard(raw, { revealPayout: true, includeWelcomeToken: true });
}

function welcomeKitPublicPayload(u) {
  if (!u || u.role !== 'doctor' || u.verification_status !== 'approved') return null;
  const { SUPPORT_WHATSAPP, SUPPORT_EMAIL, FRONTEND_ORIGIN } = require('./config');
  const card = publicDoctorCard(u, { includeWelcomeToken: false });
  return {
    doctor: {
      name: card.name,
      username: card.username,
      qualification: card.qualification,
      specialization: card.specialization,
      registrationNumber: card.registrationNumber,
      clinicName: card.clinicName,
      profileUrl: card.profileUrl,
      profilePath: card.profilePath,
    },
    welcomeKitStatus: card.welcomeKitStatus,
    supportWhatsApp: SUPPORT_WHATSAPP,
    supportEmail: SUPPORT_EMAIL,
    frontendOrigin: String(FRONTEND_ORIGIN || 'https://lavkare.in').replace(/\/$/, ''),
    logoUrl: `${String(FRONTEND_ORIGIN || 'https://lavkare.in').replace(/\/$/, '')}/assets/lavkare-logo.png`,
  };
}

async function findUserById(id) {
  if (usingMemory) return mem.users.find((u) => u.id === id) || null;
  const res = await query('SELECT * FROM users WHERE id=$1 LIMIT 1', [id]);
  return res.rows[0] || null;
}

async function findUserByUsername(username) {
  const u = String(username || '').replace(/^@/, '').trim().toLowerCase();
  if (!u) return null;
  if (usingMemory) return mem.users.find((x) => String(x.username || '').toLowerCase() === u) || null;
  const res = await query('SELECT * FROM users WHERE lower(username) = $1 LIMIT 1', [u]);
  return res.rows[0] || null;
}

async function listDoctors({ verifiedOnly = true } = {}) {
  if (usingMemory) {
    return mem.users
      .filter((u) => u.role === 'doctor' && (!verifiedOnly || u.verification_status === 'approved'))
      .map(publicDoctorCard);
  }
  const res = await query(
    verifiedOnly
      ? `SELECT * FROM users WHERE role='doctor' AND verification_status='approved' ORDER BY name`
      : `SELECT * FROM users WHERE role='doctor' ORDER BY name`
  );
  return res.rows.map(publicDoctorCard);
}

async function updateUser(id, patch, actor) {
  const user = await findUserById(id);
  if (!user) return null;
  const next = {
    name: patch.name != null ? patch.name : user.name,
    username: patch.username != null
      ? require('./username').normalizeUsername(patch.username)
      : user.username,
    phone: (() => {
      if (patch.phone == null) return user.phone;
      const { normalizeIndianPhone } = require('./phone');
      const raw = String(patch.phone || '').trim();
      if (!raw) return '';
      const norm = normalizeIndianPhone(raw);
      if (!norm) {
        const err = new Error('Enter a valid Indian mobile number (10 digits, starting with 6–9)');
        err.status = 400;
        throw err;
      }
      return norm;
    })(),
    google_sub: patch.googleSub != null ? (String(patch.googleSub).trim() || null) : user.google_sub,
    picture_url: patch.pictureUrl != null ? String(patch.pictureUrl).trim() : (user.picture_url || ''),
    qualification: patch.qualification != null ? patch.qualification : user.qualification,
    specialization: patch.specialization != null ? patch.specialization : user.specialization,
    registration_number: patch.registrationNumber != null ? patch.registrationNumber : user.registration_number,
    registration_council: patch.registrationCouncil != null ? patch.registrationCouncil : user.registration_council,
    registration_year: patch.registrationYear != null ? patch.registrationYear : user.registration_year,
    is_self_coordinator: patch.isSelfCoordinator != null ? !!patch.isSelfCoordinator : user.is_self_coordinator,
    upi_id: patch.upiId != null ? patch.upiId : user.upi_id,
    upi_qr_url: patch.upiQrUrl != null ? patch.upiQrUrl : user.upi_qr_url,
    online_fee: patch.onlineFee != null ? Number(patch.onlineFee) : user.online_fee,
    in_clinic_fee: (patch.inClinicFee != null || patch.clinicFee != null)
      ? Number(patch.inClinicFee != null ? patch.inClinicFee : patch.clinicFee)
      : user.in_clinic_fee,
    payout_method: patch.payoutMethod != null
      ? (String(patch.payoutMethod).toLowerCase() === 'bank' ? 'bank' : 'upi')
      : (user.payout_method || 'upi'),
    account_holder_name: patch.accountHolderName != null ? String(patch.accountHolderName).trim() : (user.account_holder_name || ''),
    bank_account_number: patch.bankAccountNumber != null ? String(patch.bankAccountNumber).replace(/\s+/g, '') : (user.bank_account_number || ''),
    ifsc_code: patch.ifscCode != null ? String(patch.ifscCode).trim().toUpperCase() : (user.ifsc_code || ''),
    pan_number: patch.panNumber != null ? String(patch.panNumber).trim().toUpperCase() : (user.pan_number || ''),
    default_meet_url: patch.defaultMeetUrl != null ? patch.defaultMeetUrl : user.default_meet_url,
    medical_stream: patch.medicalStream != null ? patch.medicalStream : user.medical_stream,
    hpr_id: patch.hprId != null ? String(patch.hprId).replace(/\D/g, '').slice(0, 14) : user.hpr_id,
    certificate_urls: patch.certificateUrls != null ? patch.certificateUrls : (user.certificate_urls || []),
    verification_meta: patch.verificationMeta != null ? patch.verificationMeta : (user.verification_meta || {}),
    phone_verified: patch.phoneVerified != null ? !!patch.phoneVerified : !!user.phone_verified,
    abdm_hpr_verified: patch.abdmHprVerified != null ? !!patch.abdmHprVerified : !!user.abdm_hpr_verified,
    abdm_hpr_verified_at: patch.abdmHprVerifiedAt != null ? patch.abdmHprVerifiedAt : user.abdm_hpr_verified_at,
    abha_number: patch.abhaNumber != null ? String(patch.abhaNumber) : (user.abha_number || ''),
    abha_address: patch.abhaAddress != null ? String(patch.abhaAddress) : (user.abha_address || ''),
    abha_verified: patch.abhaVerified != null ? !!patch.abhaVerified : !!user.abha_verified,
    abha_link_meta: patch.abhaLinkMeta != null ? patch.abhaLinkMeta : (user.abha_link_meta || {}),
    clinic_name: patch.clinicName != null ? patch.clinicName : user.clinic_name,
    clinic_address: patch.clinicAddress != null ? patch.clinicAddress : user.clinic_address,
    clinic_timings: patch.clinicTimings != null ? patch.clinicTimings : (user.clinic_timings || ''),
    clinic_maps_url: patch.clinicMapsUrl != null ? patch.clinicMapsUrl : user.clinic_maps_url,
    clinic_lat: patch.clinicLat != null ? (patch.clinicLat === '' ? null : Number(patch.clinicLat)) : user.clinic_lat,
    clinic_lng: patch.clinicLng != null ? (patch.clinicLng === '' ? null : Number(patch.clinicLng)) : user.clinic_lng,
    google_place_id: patch.googlePlaceId != null ? String(patch.googlePlaceId).trim() : (user.google_place_id || ''),
    google_maps_uri: patch.googleMapsUri != null ? String(patch.googleMapsUri).trim() : (user.google_maps_uri || ''),
    google_profile_linked: patch.googleProfileLinked != null
      ? !!patch.googleProfileLinked
      : !!user.google_profile_linked,
    verification_status: patch.verificationStatus != null ? patch.verificationStatus : user.verification_status,
    verified_at: patch.verifiedAt != null ? patch.verifiedAt : user.verified_at,
    verified_by: patch.verifiedBy != null ? patch.verifiedBy : user.verified_by,
    letterhead: patch.letterhead != null
      ? (typeof patch.letterhead === 'object' ? patch.letterhead : user.letterhead || {})
      : (user.letterhead || {}),
    doctor_rejection_reason: patch.doctorRejectionReason != null
      ? String(patch.doctorRejectionReason)
      : (user.doctor_rejection_reason || ''),
    welcome_kit_status: patch.welcomeKitStatus != null
      ? String(patch.welcomeKitStatus)
      : (user.welcome_kit_status || 'not_generated'),
    welcome_kit_notes: patch.welcomeKitNotes != null
      ? String(patch.welcomeKitNotes)
      : (user.welcome_kit_notes || ''),
    welcome_kit_share_token: patch.welcomeKitShareToken != null
      ? (patch.welcomeKitShareToken || null)
      : (user.welcome_kit_share_token || null),
    welcome_kit_delivered_at: patch.welcomeKitDeliveredAt !== undefined
      ? patch.welcomeKitDeliveredAt
      : (user.welcome_kit_delivered_at || null),
  };

  if (usingMemory) {
    Object.assign(user, next);
    await audit(actor, 'user.update', { id });
    return publicUser(user, { revealPayout: true });
  }
  await query(
    `UPDATE users SET
      name=$2, username=$3, phone=$4, qualification=$5, specialization=$6,
      registration_number=$7, registration_council=$8, registration_year=$9,
      certificate_urls=$10::jsonb, is_self_coordinator=$11, upi_id=$12, upi_qr_url=$13,
      online_fee=$14, in_clinic_fee=$15, default_meet_url=$16,
      verification_status=$17, verified_at=$18, verified_by=$19,
      clinic_name=$20, clinic_address=$21, clinic_maps_url=$22, clinic_lat=$23, clinic_lng=$24,
      medical_stream=$25, hpr_id=$26, verification_meta=$27::jsonb, phone_verified=$28,
      abdm_hpr_verified=$29, abdm_hpr_verified_at=$30, abha_number=$31, abha_address=$32,
      abha_verified=$33, abha_link_meta=$34::jsonb, letterhead=$35::jsonb,
      payout_method=$36, account_holder_name=$37, bank_account_number=$38, ifsc_code=$39, pan_number=$40,
      doctor_rejection_reason=$41, welcome_kit_status=$42, welcome_kit_notes=$43,
      welcome_kit_share_token=$44, welcome_kit_delivered_at=$45,
      clinic_timings=$46, google_place_id=$47, google_maps_uri=$48, google_profile_linked=$49,
      google_sub=$50, picture_url=$51
     WHERE id=$1`,
    [
      id, next.name, next.username || null, next.phone || null, next.qualification || null,
      next.specialization || null, next.registration_number || null, next.registration_council || null,
      next.registration_year || null, JSON.stringify(next.certificate_urls || []),
      next.is_self_coordinator !== false, next.upi_id || '', next.upi_qr_url || '',
      next.online_fee ?? 500, next.in_clinic_fee ?? 400, next.default_meet_url || '',
      next.verification_status || 'pending', next.verified_at || null, next.verified_by || null,
      next.clinic_name || '', next.clinic_address || '', next.clinic_maps_url || '',
      next.clinic_lat != null && Number.isFinite(Number(next.clinic_lat)) ? Number(next.clinic_lat) : null,
      next.clinic_lng != null && Number.isFinite(Number(next.clinic_lng)) ? Number(next.clinic_lng) : null,
      next.medical_stream || '', next.hpr_id || '',
      JSON.stringify(next.verification_meta || {}),
      !!next.phone_verified,
      !!next.abdm_hpr_verified,
      next.abdm_hpr_verified_at || null,
      next.abha_number || '',
      next.abha_address || '',
      !!next.abha_verified,
      JSON.stringify(next.abha_link_meta || {}),
      JSON.stringify(next.letterhead || {}),
      next.payout_method || 'upi',
      next.account_holder_name || '',
      next.bank_account_number || '',
      next.ifsc_code || '',
      next.pan_number || '',
      next.doctor_rejection_reason || '',
      next.welcome_kit_status || 'not_generated',
      next.welcome_kit_notes || '',
      next.welcome_kit_share_token || null,
      next.welcome_kit_delivered_at || null,
      next.clinic_timings || '',
      next.google_place_id || '',
      next.google_maps_uri || '',
      !!next.google_profile_linked,
      next.google_sub || null,
      next.picture_url || '',
    ]
  );
  await audit(actor, 'user.update', { id });
  return publicUser(await findUserById(id), { revealPayout: true });
}

async function createConsent({ userId, role, appointmentId, consentType, policyVersion, ip, userAgent }) {
  const row = {
    id: uid('consent'),
    user_id: userId,
    role,
    appointment_id: appointmentId || null,
    consent_type: consentType,
    policy_version: policyVersion,
    accepted_at: new Date().toISOString(),
    ip_address: ip || null,
    user_agent: userAgent || null,
  };
  if (usingMemory) {
    mem.consents.push(row);
    return row;
  }
  await query(
    `INSERT INTO consents (id, user_id, role, appointment_id, consent_type, policy_version, ip_address, user_agent)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [row.id, row.user_id, row.role, row.appointment_id, row.consent_type, row.policy_version, row.ip_address, row.user_agent]
  );
  return row;
}

async function hasConsent(userId, consentType, policyVersion) {
  if (usingMemory) {
    return mem.consents.some(
      (c) => c.user_id === userId && c.consent_type === consentType
        && (!policyVersion || c.policy_version === policyVersion)
    );
  }
  const res = await query(
    policyVersion
      ? `SELECT 1 FROM consents WHERE user_id=$1 AND consent_type=$2 AND policy_version=$3 LIMIT 1`
      : `SELECT 1 FROM consents WHERE user_id=$1 AND consent_type=$2 LIMIT 1`,
    policyVersion ? [userId, consentType, policyVersion] : [userId, consentType]
  );
  return !!res.rows.length;
}

async function listUserConsents(userId) {
  if (usingMemory) return mem.consents.filter((c) => c.user_id === userId);
  const res = await query(
    `SELECT id, consent_type, policy_version, accepted_at, appointment_id
     FROM consents WHERE user_id=$1 ORDER BY accepted_at DESC`,
    [userId]
  );
  return res.rows;
}

async function savePushSubscription(userId, sub, userAgent) {
  const endpoint = sub?.endpoint;
  const p256dh = sub?.keys?.p256dh;
  const auth = sub?.keys?.auth;
  if (!endpoint || !p256dh || !auth) {
    const err = new Error('Invalid push subscription');
    err.status = 400;
    throw err;
  }
  const row = {
    id: uid('push'),
    user_id: userId,
    endpoint,
    p256dh,
    auth,
    user_agent: userAgent || null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  if (usingMemory) {
    const i = mem.push_subscriptions.findIndex((x) => x.endpoint === endpoint);
    if (i >= 0) mem.push_subscriptions[i] = { ...mem.push_subscriptions[i], ...row, id: mem.push_subscriptions[i].id };
    else mem.push_subscriptions.push(row);
    return row;
  }
  await query(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (endpoint) DO UPDATE SET
       user_id=EXCLUDED.user_id, p256dh=EXCLUDED.p256dh, auth=EXCLUDED.auth,
       user_agent=EXCLUDED.user_agent, updated_at=NOW()`,
    [row.id, userId, endpoint, p256dh, auth, userAgent || null]
  );
  return row;
}

async function deletePushSubscription(userId, endpoint) {
  if (usingMemory) {
    mem.push_subscriptions = mem.push_subscriptions.filter(
      (x) => !(x.user_id === userId && (!endpoint || x.endpoint === endpoint))
    );
    return;
  }
  if (endpoint) {
    await query(`DELETE FROM push_subscriptions WHERE user_id=$1 AND endpoint=$2`, [userId, endpoint]);
  } else {
    await query(`DELETE FROM push_subscriptions WHERE user_id=$1`, [userId]);
  }
}

async function listPushSubscriptions(userId) {
  if (usingMemory) return mem.push_subscriptions.filter((x) => x.user_id === userId);
  const res = await query(`SELECT * FROM push_subscriptions WHERE user_id=$1`, [userId]);
  return res.rows;
}

async function linkCoordinator(doctorUserId, coordinatorUsername, actor) {
  const coord = await findUserByUsername(coordinatorUsername);
  if (!coord || coord.role !== 'coordinator') {
    const err = new Error('Coordinator username not found');
    err.status = 404;
    throw err;
  }
  const existing = usingMemory
    ? mem.doctor_coordinators.find((l) => l.doctor_user_id === doctorUserId && l.coordinator_user_id === coord.id)
    : (await query(
        `SELECT * FROM doctor_coordinators WHERE doctor_user_id=$1 AND coordinator_user_id=$2`,
        [doctorUserId, coord.id]
      )).rows[0];

  if (existing) {
    if (usingMemory) {
      existing.status = 'approved';
      await audit(actor, 'coordinator.link', { doctorUserId, coordinatorId: coord.id });
      return { ...existing, coordinator: publicUser(coord) };
    }
    await query(`UPDATE doctor_coordinators SET status='approved' WHERE id=$1`, [existing.id]);
    await audit(actor, 'coordinator.link', { doctorUserId, coordinatorId: coord.id });
    return { ...existing, status: 'approved', coordinator: publicUser(coord) };
  }

  const row = {
    id: uid('dc'),
    doctor_user_id: doctorUserId,
    coordinator_user_id: coord.id,
    status: 'approved',
    created_at: new Date().toISOString(),
  };
  if (usingMemory) {
    mem.doctor_coordinators.push(row);
  } else {
    await query(
      `INSERT INTO doctor_coordinators (id, doctor_user_id, coordinator_user_id, status)
       VALUES ($1,$2,$3,'approved')`,
      [row.id, row.doctor_user_id, row.coordinator_user_id]
    );
  }
  await audit(actor, 'coordinator.link', { doctorUserId, coordinatorId: coord.id });
  return { ...row, coordinator: publicUser(coord) };
}

async function listDoctorCoordinators(doctorUserId) {
  if (usingMemory) {
    return mem.doctor_coordinators
      .filter((l) => l.doctor_user_id === doctorUserId && l.status === 'approved')
      .map((l) => ({ ...l, coordinator: publicUser(mem.users.find((u) => u.id === l.coordinator_user_id)) }));
  }
  const res = await query(
    `SELECT dc.*, u.email, u.name, u.username, u.phone, u.role
     FROM doctor_coordinators dc
     JOIN users u ON u.id = dc.coordinator_user_id
     WHERE dc.doctor_user_id=$1 AND dc.status='approved'`,
    [doctorUserId]
  );
  return res.rows.map((r) => ({
    id: r.id,
    doctor_user_id: r.doctor_user_id,
    coordinator_user_id: r.coordinator_user_id,
    status: r.status,
    created_at: r.created_at,
    coordinator: publicUser({
      id: r.coordinator_user_id, email: r.email, name: r.name, username: r.username,
      phone: r.phone, role: r.role, verification_status: 'approved',
    }),
  }));
}

async function listCoordinatorDoctors(coordinatorUserId) {
  if (usingMemory) {
    return mem.doctor_coordinators
      .filter((l) => l.coordinator_user_id === coordinatorUserId && l.status === 'approved')
      .map((l) => publicDoctorCard(mem.users.find((u) => u.id === l.doctor_user_id)))
      .filter(Boolean);
  }
  const res = await query(
    `SELECT u.* FROM doctor_coordinators dc
     JOIN users u ON u.id = dc.doctor_user_id
     WHERE dc.coordinator_user_id=$1 AND dc.status='approved'`,
    [coordinatorUserId]
  );
  return res.rows.map(publicDoctorCard);
}

async function doctorAllowsCoordinator(doctorUserId, coordinatorUserId) {
  if (usingMemory) {
    return mem.doctor_coordinators.some(
      (l) => l.doctor_user_id === doctorUserId && l.coordinator_user_id === coordinatorUserId && l.status === 'approved'
    );
  }
  const res = await query(
    `SELECT 1 FROM doctor_coordinators WHERE doctor_user_id=$1 AND coordinator_user_id=$2 AND status='approved' LIMIT 1`,
    [doctorUserId, coordinatorUserId]
  );
  return !!res.rows.length;
}

function buildUpiIntent({ upiId, payeeName, amount, bookingRef: ref }) {
  const pa = encodeURIComponent(String(upiId || '').trim());
  const pn = encodeURIComponent(String(payeeName || 'LavKare Doctor').slice(0, 50));
  const am = encodeURIComponent(String(Number(amount) || 0));
  const tn = encodeURIComponent(String(ref || 'LK'));
  return `upi://pay?pa=${pa}&pn=${pn}&am=${am}&cu=INR&tn=${tn}`;
}

async function audit(actor, action, meta = {}) {
  if (usingMemory) {
    mem.audit_events.push({
      actor_id: actor?.id, actor_role: actor?.role, action, meta,
      created_at: new Date().toISOString(),
    });
    return;
  }
  await query(
    `INSERT INTO audit_events (actor_id, actor_role, action, meta) VALUES ($1,$2,$3,$4::jsonb)`,
    [actor?.id || null, actor?.role || null, action, JSON.stringify(meta)]
  );
}

async function getClinicState(viewerRole) {
  if (usingMemory) {
    return {
      ...mem.clinic_state,
      appointments: mem.appointments.map((r) => mapApptRow(r, { viewerRole })),
    };
  }
  const cs = await query('SELECT * FROM clinic_state WHERE id = 1');
  const row = cs.rows[0];
  const ap = await query('SELECT * FROM appointments ORDER BY date, time');
  return {
    doctorName: row.doctor_name,
    doctorId: row.doctor_id,
    doctorStatus: row.doctor_status,
    slotCapacity: row.slot_capacity,
    consultationFees: { online: row.online_fee, inClinic: row.in_clinic_fee },
    upi: { id: row.upi_id || '', qrCodeDataUrl: row.upi_qr_data_url || '' },
    notification: row.notification,
    updatedAt: new Date(row.updated_at).getTime(),
    appointments: ap.rows.map((r) => mapApptRow(r, { viewerRole })),
    ...(row.payload || {}),
  };
}

async function putClinicState(patch, actor) {
  if (usingMemory) {
    mem.clinic_state = { ...mem.clinic_state, ...patch, updatedAt: Date.now() };
    if (Array.isArray(patch.appointments)) {
      // Keep memory appointments authoritative via patchAppointment paths
    }
    await audit(actor, 'clinic_state.put', { keys: Object.keys(patch) });
    return getClinicState(actor?.role);
  }
  const current = await getClinicState(actor?.role);
  const next = { ...current, ...patch, updatedAt: Date.now() };
  await query(
    `UPDATE clinic_state SET
      doctor_name=$1, doctor_id=$2, doctor_status=$3, slot_capacity=$4,
      online_fee=$5, in_clinic_fee=$6, upi_id=$7, upi_qr_data_url=$8,
      notification=$9::jsonb, payload=$10::jsonb, updated_at=NOW()
     WHERE id=1`,
    [
      next.doctorName, next.doctorId, next.doctorStatus, next.slotCapacity,
      next.consultationFees?.online || 500, next.consultationFees?.inClinic || 400,
      next.upi?.id || '', next.upi?.qrCodeDataUrl || '',
      JSON.stringify(next.notification || null),
      JSON.stringify({}),
    ]
  );
  await audit(actor, 'clinic_state.put', { keys: Object.keys(patch) });
  return getClinicState(actor?.role);
}

async function insertAppointmentPg(a) {
  await query(
    `INSERT INTO appointments (
      id, patient_name, age, gender, weight, chief_complaint, date, time, mode, status,
      payment_status, fee_amount, utr_number, payment_screenshot_url, meet_link, has_reports,
      labs, report_note, checked_in_status, checked_in_at, data,
      patient_user_id, doctor_user_id, booking_ref, consent_id, patient_refund_upi,
      rejection_reason, delay_minutes, delay_note, meet_released_at,
      join_token, jitsi_room, telemedicine_consent_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18,$19,$20,$21::jsonb,
      $22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33
    ) ON CONFLICT (id) DO NOTHING`,
    [
      a.id, a.patientName, a.age || null, a.gender || null, a.weight || null, a.chiefComplaint || '',
      a.date, a.time, a.mode, a.status || 'pending_payment',
      a.paymentStatus || 'unpaid', a.feeAmount || 0, a.utrNumber || '', a.paymentScreenshotUrl || '',
      a.meetLink || '', !!a.hasReports, JSON.stringify(a.labs || []), a.reportNote || '',
      a.checkedInStatus || 'not_arrived', a.checkedInAt || null, JSON.stringify({}),
      a.patientUserId || null, a.doctorUserId || null, a.bookingRef || bookingRef(),
      a.consentId || null, a.patientRefundUpi || '', a.rejectionReason || '',
      a.delayMinutes || 0, a.delayNote || '', a.meetReleasedAt || null,
      a.joinToken || null, a.jitsiRoom || null, a.telemedicineConsentAt || null,
    ]
  );
  if (a.patientPhone) {
    await query(
      `UPDATE appointments SET data = COALESCE(data,'{}'::jsonb) || $2::jsonb WHERE id=$1`,
      [a.id, JSON.stringify({ patientPhone: a.patientPhone })]
    );
  }
  await query(
    `UPDATE appointments SET
       gross_amount=COALESCE($2, fee_amount),
       platform_fee_percent=$3,
       platform_fee_amount=$4,
       doctor_net_amount=$5,
       payout_status=COALESCE($6, 'not_applicable'),
       payout_utr=COALESCE($7, ''),
       settled_at=$8
     WHERE id=$1`,
    [
      a.id,
      a.grossAmount != null ? a.grossAmount : (a.feeAmount || 0),
      a.platformFeePercent != null ? a.platformFeePercent : null,
      a.platformFeeAmount != null ? a.platformFeeAmount : null,
      a.doctorNetAmount != null ? a.doctorNetAmount : null,
      a.payoutStatus || 'not_applicable',
      a.payoutUtr || '',
      a.settledAt || null,
    ]
  );
}

function toMemAppt(a) {
  return {
    id: a.id,
    patient_user_id: a.patientUserId || null,
    doctor_user_id: a.doctorUserId || null,
    booking_ref: a.bookingRef || bookingRef(),
    consent_id: a.consentId || null,
    patient_name: a.patientName,
    age: a.age || null,
    gender: a.gender || null,
    weight: a.weight || null,
    chief_complaint: a.chiefComplaint || '',
    date: a.date,
    time: a.time,
    mode: a.mode,
    status: a.status || 'pending_payment',
    payment_status: a.paymentStatus || 'unpaid',
    fee_amount: a.feeAmount || 0,
    gross_amount: a.grossAmount != null ? a.grossAmount : (a.feeAmount || 0),
    platform_fee_percent: a.platformFeePercent != null ? a.platformFeePercent : null,
    platform_fee_amount: a.platformFeeAmount != null ? a.platformFeeAmount : null,
    doctor_net_amount: a.doctorNetAmount != null ? a.doctorNetAmount : null,
    payout_status: a.payoutStatus || 'not_applicable',
    payout_utr: a.payoutUtr || '',
    settled_at: a.settledAt || null,
    utr_number: a.utrNumber || '',
    payment_screenshot_url: a.paymentScreenshotUrl || '',
    patient_refund_upi: a.patientRefundUpi || '',
    rejection_reason: a.rejectionReason || '',
    meet_link: a.meetLink || '',
    meet_released_at: a.meetReleasedAt || null,
    join_token: a.joinToken || null,
    jitsi_room: a.jitsiRoom || null,
    telemedicine_consent_at: a.telemedicineConsentAt || null,
    has_reports: !!a.hasReports,
    labs: a.labs || [],
    report_note: a.reportNote || '',
    checked_in_status: a.checkedInStatus || 'not_arrived',
    checked_in_at: a.checkedInAt || null,
    delay_minutes: a.delayMinutes || 0,
    delay_note: a.delayNote || '',
    data: a.patientPhone ? { patientPhone: a.patientPhone } : {},
  };
}

async function enrichAppointment(mapped) {
  if (!mapped) return mapped;
  const doctorId = mapped.doctorUserId;
  if (doctorId) {
    const doc = await findUserById(doctorId);
    if (doc) {
      mapped.doctorName = doc.name || '';
      mapped.doctorSpecialization = doc.specialization || '';
      mapped.doctorQualification = doc.qualification || '';
      mapped.clinicName = doc.clinic_name || '';
      mapped.clinicAddress = doc.clinic_address || '';
      mapped.clinicMapsUrl = doc.clinic_maps_url || '';
      mapped.clinicLat = doc.clinic_lat != null ? Number(doc.clinic_lat) : null;
      mapped.clinicLng = doc.clinic_lng != null ? Number(doc.clinic_lng) : null;
    }
  }
  const rx = await getLatestPrescriptionForAppointment(mapped.id);
  if (rx) mapped.prescription = rx;
  return mapped;
}

async function listAppointments({ viewerRole, patientUserId, doctorUserId } = {}) {
  let rows;
  if (usingMemory) {
    rows = [...mem.appointments];
  } else {
    const res = await query('SELECT * FROM appointments ORDER BY date, time');
    rows = res.rows;
  }
  if (patientUserId) rows = rows.filter((r) => (r.patient_user_id || r.patientUserId) === patientUserId);
  if (doctorUserId) rows = rows.filter((r) => (r.doctor_user_id || r.doctorUserId) === doctorUserId);
  // Backfill temporary join credentials for older appointments
  rows = await Promise.all(rows.map(async (r) => {
    if (r.join_token && r.jitsi_room) return r;
    return ensureJoinCredentials(r);
  }));
  const mapped = rows.map((r) => mapApptRow(r, { viewerRole }));
  return Promise.all(mapped.map(enrichAppointment));
}

async function getAppointment(id, viewerRole) {
  let mapped = null;
  if (usingMemory) {
    let r = mem.appointments.find((x) => x.id === id);
    if (r) r = await ensureJoinCredentials(r);
    mapped = r ? mapApptRow(r, { viewerRole }) : null;
  } else {
    let res = await query('SELECT * FROM appointments WHERE id=$1', [id]);
    if (!res.rows.length) return null;
    const ensured = await ensureJoinCredentials(res.rows[0]);
    mapped = mapApptRow(ensured, { viewerRole });
  }
  return enrichAppointment(mapped);
}

async function getAppointmentRaw(id) {
  if (usingMemory) return mem.appointments.find((x) => x.id === id) || null;
  const res = await query('SELECT * FROM appointments WHERE id=$1', [id]);
  return res.rows[0] || null;
}

async function createBooking(payload, actor, meta = {}) {
  const doctor = await findUserById(payload.doctorUserId);
  if (!doctor || doctor.role !== 'doctor') {
    const err = new Error('Doctor not found');
    err.status = 404;
    throw err;
  }
  if (doctor.verification_status !== 'approved') {
    const err = new Error('Doctor is not verified yet');
    err.status = 403;
    throw err;
  }

  const patientUser = await findUserById(actor.id);

  const mode = payload.mode === 'In-Clinic' || payload.mode === 'in_clinic' ? 'In-Clinic' : 'Online Video';
  const fee = mode === 'In-Clinic'
    ? Number(doctor.in_clinic_fee != null ? doctor.in_clinic_fee : 0)
    : Number(doctor.online_fee != null ? doctor.online_fee : 0);
  if (!(fee > 0)) {
    const err = new Error(
      mode === 'In-Clinic'
        ? 'Doctor has not set an in-clinic consultation fee yet'
        : 'Doctor has not set an online OPD consultation fee yet'
    );
    err.status = 400;
    throw err;
  }
  const ref = bookingRef();

  if (!meta.telemedicineConsent || !meta.paymentHonestyConsent) {
    const err = new Error('Telemedicine/DPDP consent and Payment Honesty Declaration are required');
    err.status = 400;
    throw err;
  }

  const policyVersion = meta.policyVersion || '2026-04-01';
  const consentTele = await createConsent({
    userId: actor.id,
    role: actor.role,
    appointmentId: null,
    consentType: 'patient_telemedicine',
    policyVersion,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  await createConsent({
    userId: actor.id,
    role: actor.role,
    appointmentId: null,
    consentType: 'patient_payment_honesty',
    policyVersion,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });
  await createConsent({
    userId: actor.id,
    role: actor.role,
    appointmentId: null,
    consentType: 'patient_booking',
    policyVersion,
    ip: meta.ip,
    userAgent: meta.userAgent,
  });

  const joinToken = newJoinToken();
  const jitsiRoom = newJitsiRoom();
  const telemedicineConsentAt = new Date().toISOString();

  const a = {
    id: uid('apt'),
    patientUserId: actor.id,
    doctorUserId: doctor.id,
    bookingRef: ref,
    consentId: consentTele.id,
    telemedicineConsentAt,
    joinToken,
    jitsiRoom,
    patientName: payload.patientName || actor.name || patientUser?.name,
    age: payload.age || null,
    gender: payload.gender || null,
    weight: payload.weight || null,
    patientPhone: payload.phone || patientUser?.phone || '',
    chiefComplaint: payload.chiefComplaint || '',
    date: payload.date,
    time: payload.time,
    mode,
    status: 'pending_payment',
    paymentStatus: 'unpaid',
    feeAmount: fee,
    grossAmount: fee,
    platformFeePercent: null,
    platformFeeAmount: null,
    doctorNetAmount: null,
    payoutStatus: 'not_applicable',
    payoutUtr: '',
    settledAt: null,
    utrNumber: '',
    paymentScreenshotUrl: '',
    patientRefundUpi: '',
    meetLink: doctor.default_meet_url || '',
    meetReleasedAt: null,
    hasReports: !!payload.hasReports,
    labs: payload.labs || [],
    reportNote: payload.reportNote || '',
    checkedInStatus: 'not_arrived',
    checkedInAt: null,
    delayMinutes: 0,
    delayNote: '',
  };

  if (usingMemory) {
    mem.appointments.push(toMemAppt(a));
  } else {
    await insertAppointmentPg(a);
  }
  await audit(actor, 'appointment.book', { id: a.id, bookingRef: ref });

  const upiIntent = buildUpiIntent({
    upiId: doctor.upi_id,
    payeeName: doctor.name,
    amount: fee,
    bookingRef: ref,
  });

  return {
    appointment: await getAppointment(a.id, actor.role),
    payment: {
      upiId: doctor.upi_id || '',
      upiQrUrl: doctor.upi_qr_url || '',
      upiIntent,
      amount: fee,
      bookingRef: ref,
      payeeName: doctor.name,
      doctorRegistration: doctor.registration_number || '',
      doctorCouncil: doctor.registration_council || '',
    },
  };
}

async function submitPayment(id, body, actor) {
  const raw = await getAppointmentRaw(id);
  if (!raw) return null;
  const patientId = raw.patient_user_id || raw.patientUserId;
  if (actor.role === 'patient' && patientId !== actor.id) {
    const err = new Error('Forbidden');
    err.status = 403;
    throw err;
  }
  const utr = String(body.utrNumber || '').trim();
  if (!utr || utr.length < 6) {
    const err = new Error('UTR number is required');
    err.status = 400;
    throw err;
  }
  const patch = {
    utrNumber: utr,
    paymentScreenshotUrl: body.paymentScreenshotUrl || '',
    patientRefundUpi: body.patientRefundUpi || '',
    paymentStatus: 'under_verification',
    status: 'under_verification',
  };
  return patchAppointment(id, patch, actor);
}

async function decidePayment(id, decision, body, actor) {
  const raw = await getAppointmentRaw(id);
  if (!raw) return null;
  let patch = {};
  if (decision === 'accept') {
    patch = { paymentStatus: 'verified', status: 'confirmed', rejectionReason: '' };
  } else if (decision === 'reject_refund') {
    patch = {
      paymentStatus: 'verified_refund_due',
      status: 'rejected_refund_due',
      rejectionReason: body.reason || '',
    };
  } else if (decision === 'reject_unpaid') {
    patch = {
      paymentStatus: 'rejected_unpaid',
      status: 'rejected_unpaid',
      rejectionReason: body.reason || 'Payment not received',
    };
  } else {
    const err = new Error('Invalid decision');
    err.status = 400;
    throw err;
  }
  const a = await patchAppointment(id, patch, actor);
  await audit(actor, 'appointment.payment_decision', { id, decision });
  return a;
}

async function checkIn(id, actor) {
  const raw = await getAppointmentRaw(id);
  if (!raw) return null;
  const patientId = raw.patient_user_id || raw.patientUserId;
  if (actor.role === 'patient' && patientId !== actor.id) {
    const err = new Error('Forbidden');
    err.status = 403;
    throw err;
  }
  const paymentStatus = raw.payment_status || raw.paymentStatus;
  const status = raw.status;
  if (paymentStatus !== 'verified' || !['confirmed', 'checked_in'].includes(status)) {
    const err = new Error('Appointment must be confirmed and paid before check-in');
    err.status = 400;
    throw err;
  }
  // 15-minute window before slot
  const date = typeof raw.date === 'string' ? raw.date.slice(0, 10) : raw.date?.toISOString?.().slice(0, 10);
  const time = raw.time;
  const slot = new Date(`${date}T${time}:00`);
  const earliest = new Date(slot.getTime() - 15 * 60 * 1000);
  if (Date.now() < earliest.getTime() && process.env.ALLOW_EARLY_CHECKIN !== 'true') {
    const err = new Error('Check-in opens 15 minutes before your slot');
    err.status = 400;
    err.code = 'TOO_EARLY';
    err.opensAt = earliest.toISOString();
    throw err;
  }
  return patchAppointment(id, {
    status: 'checked_in',
    checkedInStatus: 'waiting_room',
    checkedInAt: new Date().toISOString(),
  }, actor);
}

async function setDelay(id, { minutes, note }, actor) {
  return patchAppointment(id, {
    delayMinutes: Number(minutes) || 0,
    delayNote: note || '',
  }, actor);
}

async function ensureJoinCredentials(raw) {
  if (!raw) return raw;
  let joinToken = raw.join_token || raw.joinToken || '';
  let jitsiRoom = raw.jitsi_room || raw.jitsiRoom || '';
  if (joinToken && jitsiRoom) return raw;
  if (!joinToken) joinToken = newJoinToken();
  if (!jitsiRoom) jitsiRoom = newJitsiRoom();
  if (usingMemory) {
    raw.join_token = joinToken;
    raw.jitsi_room = jitsiRoom;
    return raw;
  }
  await query(
    `UPDATE appointments SET
       join_token = COALESCE(NULLIF(join_token,''), $2),
       jitsi_room = COALESCE(NULLIF(jitsi_room,''), $3),
       updated_at = NOW()
     WHERE id=$1`,
    [raw.id, joinToken, jitsiRoom]
  );
  return getAppointmentRaw(raw.id);
}

async function resolveJoinByToken(token) {
  const t = String(token || '').trim();
  if (!t || t.length < 16) {
    const err = new Error('Invalid consultation link');
    err.status = 404;
    throw err;
  }
  let raw;
  if (usingMemory) {
    raw = mem.appointments.find((a) => (a.join_token || a.joinToken) === t) || null;
  } else {
    const res = await query('SELECT * FROM appointments WHERE join_token=$1 LIMIT 1', [t]);
    raw = res.rows[0] || null;
  }
  if (!raw) {
    const err = new Error('Consultation link not found');
    err.status = 404;
    throw err;
  }
  raw = await ensureJoinCredentials(raw);
  const window = joinWindowState(raw);
  const doctor = await findUserById(raw.doctor_user_id || raw.doctorUserId);
  const meetReleased = !!(raw.meet_released_at || raw.meetReleasedAt);
  const googleMeetUrl = meetReleased && window.state === 'active'
    ? (raw.meet_link || raw.meetLink || doctor?.default_meet_url || '')
    : '';
  return {
    state: window.state,
    message: window.message,
    opensAt: window.opensAt || null,
    appointment: {
      id: raw.id,
      bookingRef: raw.booking_ref || raw.bookingRef || '',
      date: typeof raw.date === 'string' ? raw.date.slice(0, 10) : raw.date?.toISOString?.().slice(0, 10),
      time: raw.time,
      mode: raw.mode,
      status: raw.status,
      patientName: raw.patient_name || raw.patientName || '',
      doctorName: doctor?.name || '',
      doctorSpecialization: doctor?.specialization || '',
    },
    jitsiRoom: window.state === 'active' ? (raw.jitsi_room || raw.jitsiRoom || '') : '',
    googleMeetUrl: googleMeetUrl || '',
    joinPath: `/join/${raw.join_token || raw.joinToken}`,
  };
}

async function releaseMeet(id, actor, meetLinkOverride) {
  const raw0 = await getAppointmentRaw(id);
  if (!raw0) return null;
  await ensureJoinCredentials(raw0);
  const raw = await getAppointmentRaw(id);
  const paymentStatus = raw.payment_status || raw.paymentStatus;
  if (paymentStatus !== 'verified') {
    const err = new Error('Meet link can only be shared for verified paid appointments');
    err.status = 400;
    throw err;
  }
  let meet = meetLinkOverride || raw.meet_link || raw.meetLink || '';
  if (!meet) {
    const doctor = await findUserById(raw.doctor_user_id || raw.doctorUserId);
    meet = doctor?.default_meet_url || '';
  }
  if (!meet) {
    const err = new Error('No Meet URL configured — patients can still join via the LavKare consultation room');
    err.status = 400;
    throw err;
  }
  return patchAppointment(id, {
    meetLink: meet,
    meetReleasedAt: new Date().toISOString(),
  }, actor);
}

async function upsertAppointment(a, actor) {
  if (!a.id) a.id = uid('apt');
  if (!a.bookingRef) a.bookingRef = bookingRef();
  if (usingMemory) {
    const i = mem.appointments.findIndex((x) => x.id === a.id);
    const row = toMemAppt({ ...a });
    if (i >= 0) mem.appointments[i] = { ...mem.appointments[i], ...row };
    else mem.appointments.push(row);
    await audit(actor, 'appointment.upsert', { id: a.id });
    return mapApptRow(mem.appointments.find((x) => x.id === a.id), { viewerRole: actor?.role });
  }
  await insertAppointmentPg(a);
  await query(
    `UPDATE appointments SET
      patient_name=$2, age=$3, gender=$4, weight=$5, chief_complaint=$6, date=$7, time=$8, mode=$9, status=$10,
      payment_status=$11, fee_amount=$12, utr_number=$13, payment_screenshot_url=$14, meet_link=$15, has_reports=$16,
      labs=$17::jsonb, report_note=$18, checked_in_status=$19, checked_in_at=$20,
      patient_user_id=$21, doctor_user_id=$22, booking_ref=$23, consent_id=$24, patient_refund_upi=$25,
      rejection_reason=$26, delay_minutes=$27, delay_note=$28, meet_released_at=$29, updated_at=NOW()
     WHERE id=$1`,
    [
      a.id, a.patientName, a.age || null, a.gender || null, a.weight || null, a.chiefComplaint || '',
      a.date, a.time, a.mode, a.status || 'pending_payment', a.paymentStatus || 'unpaid', a.feeAmount || 0,
      a.utrNumber || '', a.paymentScreenshotUrl || '', a.meetLink || '', !!a.hasReports,
      JSON.stringify(a.labs || []), a.reportNote || '', a.checkedInStatus || 'not_arrived', a.checkedInAt || null,
      a.patientUserId || null, a.doctorUserId || null, a.bookingRef || null, a.consentId || null,
      a.patientRefundUpi || '', a.rejectionReason || '', a.delayMinutes || 0, a.delayNote || '',
      a.meetReleasedAt || null,
    ]
  );
  await audit(actor, 'appointment.upsert', { id: a.id });
  return getAppointment(a.id, actor?.role);
}

async function patchAppointment(id, patch, actor) {
  const raw = await getAppointmentRaw(id);
  if (!raw) return null;
  const current = mapApptRow(raw, { viewerRole: 'doctor' }); // staff view for merge
  // Re-read raw meet for staff merge
  const merged = {
    ...current,
    meetLink: raw.meet_link || raw.meetLink || current.meetLink,
    meetReleasedAt: patch.meetReleasedAt !== undefined ? patch.meetReleasedAt : (raw.meet_released_at || raw.meetReleasedAt),
    ...patch,
    id,
  };
  // Map camel → ensure fields
  if (usingMemory) {
    const i = mem.appointments.findIndex((x) => x.id === id);
    const row = toMemAppt(merged);
    mem.appointments[i] = { ...mem.appointments[i], ...row };
    await audit(actor, 'appointment.patch', { id, keys: Object.keys(patch) });
    return mapApptRow(mem.appointments[i], { viewerRole: actor?.role });
  }
  await upsertAppointment(merged, actor);
  return getAppointment(id, actor?.role);
}

async function listBookingRequests() {
  if (usingMemory) return [...mem.booking_requests];
  const res = await query(`SELECT * FROM booking_requests WHERE status <> 'closed' ORDER BY created_at DESC`);
  return res.rows.map(mapReqRow);
}

async function upsertBookingRequest(r, actor) {
  if (!r.id) r.id = uid('req');
  if (usingMemory) {
    const i = mem.booking_requests.findIndex((x) => x.id === r.id);
    if (i >= 0) mem.booking_requests[i] = { ...mem.booking_requests[i], ...r };
    else mem.booking_requests.unshift(r);
    await audit(actor, 'booking.upsert', { id: r.id });
    return r;
  }
  await query(
    `INSERT INTO booking_requests (
      id, patient_name, age, gender, phone, mode, preferred_date, preferred_time,
      payment_note, report_status, reports_meta, status, data
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)
    ON CONFLICT (id) DO UPDATE SET
      patient_name=EXCLUDED.patient_name, age=EXCLUDED.age, gender=EXCLUDED.gender, phone=EXCLUDED.phone,
      mode=EXCLUDED.mode, preferred_date=EXCLUDED.preferred_date, preferred_time=EXCLUDED.preferred_time,
      payment_note=EXCLUDED.payment_note, report_status=EXCLUDED.report_status, reports_meta=EXCLUDED.reports_meta,
      status=EXCLUDED.status, updated_at=NOW()`,
    [
      r.id, r.patientName, r.age || null, r.gender || null, r.phone || '', r.mode,
      r.preferredDate || null, r.preferredTime || null, r.paymentNote || '',
      r.reportStatus || '', r.reportsMeta || '', r.status || 'incoming', JSON.stringify({}),
    ]
  );
  await audit(actor, 'booking.upsert', { id: r.id });
  return r;
}

async function patchBookingRequest(id, patch, actor) {
  if (usingMemory) {
    const i = mem.booking_requests.findIndex((x) => x.id === id);
    if (i < 0) return null;
    mem.booking_requests[i] = { ...mem.booking_requests[i], ...patch };
    await audit(actor, 'booking.patch', { id });
    return mem.booking_requests[i];
  }
  const existing = await query('SELECT * FROM booking_requests WHERE id=$1', [id]);
  if (!existing.rows.length) return null;
  const r = { ...mapReqRow(existing.rows[0]), ...patch, id };
  await upsertBookingRequest(r, actor);
  return r;
}

function mapPrescription(row) {
  if (!row) return null;
  const payload = row.payload && typeof row.payload === 'object' ? row.payload : {};
  return {
    id: row.id || payload.id,
    apptId: row.appt_id || payload.apptId || null,
    consultationId: row.consultation_id || payload.consultationId || null,
    doctorId: row.doctor_id || payload.doctorId || null,
    patientName: row.patient_name || payload.patientName || '',
    createdAt: row.created_at || payload.createdAt || null,
    diagnosis: payload.dx || payload.diagnosis || '',
    meds: payload.meds || payload.medicines || [],
    advice: payload.advice || payload.adviceText || '',
    followUp: payload.followUp || '',
    notes: payload.notes || payload.clinicalNotes || '',
    raw: payload,
  };
}

async function getLatestPrescriptionForAppointment(apptId) {
  if (!apptId) return null;
  if (usingMemory) {
    const hit = mem.prescriptions.find((p) => (p.apptId || p.appt_id) === apptId);
    return hit ? mapPrescription({ ...hit, payload: hit, appt_id: hit.apptId }) : null;
  }
  const res = await query(
    `SELECT * FROM prescriptions WHERE appt_id=$1 ORDER BY created_at DESC LIMIT 1`,
    [apptId]
  );
  return res.rows[0] ? mapPrescription(res.rows[0]) : null;
}

async function savePrescription(rx, actor) {
  if (!rx.id) rx.id = uid('rx');
  if (usingMemory) {
    mem.prescriptions.unshift(rx);
    await audit(actor, 'prescription.save', { id: rx.id });
    return rx;
  }
  await query(
    `INSERT INTO prescriptions (id, appt_id, consultation_id, doctor_id, patient_name, payload)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
    [rx.id, rx.apptId || null, rx.consultationId || null, rx.doctorId || null, rx.patientName || null, JSON.stringify(rx)]
  );
  await audit(actor, 'prescription.save', { id: rx.id });
  return rx;
}

function hoursUntilAppointment(dateStr, timeStr) {
  const start = new Date(`${String(dateStr).slice(0, 10)}T${String(timeStr || '00:00').slice(0, 5)}:00`);
  return (start.getTime() - Date.now()) / 3600000;
}

async function requestReschedule(appointmentId, { preferredDate, preferredTime }, actor) {
  const raw = await getAppointmentRaw(appointmentId);
  if (!raw) {
    const err = new Error('Appointment not found');
    err.status = 404;
    throw err;
  }
  const patientId = raw.patient_user_id || raw.patientUserId;
  if (actor.role === 'patient' && patientId !== actor.id) {
    const err = new Error('Forbidden');
    err.status = 403;
    throw err;
  }
  const dateStr = typeof raw.date === 'string' ? raw.date.slice(0, 10) : raw.date?.toISOString?.().slice(0, 10);
  const hours = hoursUntilAppointment(dateStr, raw.time);
  if (hours < 2) {
    const err = new Error('Reschedule requests must be made at least 2 hours before the appointment');
    err.status = 400;
    throw err;
  }
  if (!preferredDate || !preferredTime) {
    const err = new Error('preferredDate and preferredTime are required');
    err.status = 400;
    throw err;
  }
  const window = hours >= 6 ? 'gte_6h' : 'lt_6h';
  const now = new Date().toISOString();
  if (usingMemory) {
    Object.assign(raw, {
      reschedule_requested_at: now,
      requested_date: preferredDate,
      requested_time: preferredTime,
      reschedule_status: 'pending',
      reschedule_window: window,
    });
  } else {
    await query(
      `UPDATE appointments SET
         reschedule_requested_at=NOW(),
         requested_date=$2::date,
         requested_time=$3,
         reschedule_status='pending',
         reschedule_window=$4,
         updated_at=NOW()
       WHERE id=$1`,
      [appointmentId, preferredDate, preferredTime, window]
    );
  }
  await audit(actor, 'appointment.reschedule.request', {
    appointmentId, preferredDate, preferredTime, window, hoursUntil: hours,
  });
  return getAppointment(appointmentId, actor.role);
}

async function decideReschedule(appointmentId, decision, actor) {
  const raw = await getAppointmentRaw(appointmentId);
  if (!raw) {
    const err = new Error('Appointment not found');
    err.status = 404;
    throw err;
  }
  if ((raw.reschedule_status || '') !== 'pending') {
    const err = new Error('No pending reschedule request');
    err.status = 400;
    throw err;
  }
  const window = raw.reschedule_window || 'lt_6h';
  const reqDate = raw.requested_date
    ? (typeof raw.requested_date === 'string' ? raw.requested_date.slice(0, 10) : raw.requested_date?.toISOString?.().slice(0, 10))
    : null;
  const reqTime = raw.requested_time || '';

  if (decision === 'approved') {
    if (usingMemory) {
      raw.date = reqDate || raw.date;
      raw.time = reqTime || raw.time;
      raw.reschedule_status = 'approved';
      raw.reschedule_requested_at = raw.reschedule_requested_at;
    } else {
      await query(
        `UPDATE appointments SET
           date=COALESCE($2::date, date),
           time=COALESCE(NULLIF($3,''), time),
           reschedule_status='approved',
           updated_at=NOW()
         WHERE id=$1`,
        [appointmentId, reqDate, reqTime]
      );
    }
  } else if (decision === 'rejected') {
    const refundEligible = window === 'gte_6h';
    if (usingMemory) {
      raw.reschedule_status = 'rejected';
      raw.refund_eligible = refundEligible;
      if (refundEligible && (raw.payment_status === 'verified' || raw.paymentStatus === 'verified')) {
        raw.payment_status = 'verified_refund_due';
        raw.paymentStatus = 'verified_refund_due';
        raw.status = 'cancelled';
        raw.rejection_reason = 'Reschedule rejected — full refund eligible (≥6h notice)';
      } else {
        raw.rejection_reason = raw.rejection_reason
          || 'Reschedule rejected — non-refundable (request made less than 6 hours before appointment)';
      }
    } else {
      await query(
        `UPDATE appointments SET
           reschedule_status='rejected',
           refund_eligible=$2,
           payment_status=CASE WHEN $2 AND payment_status='verified' THEN 'verified_refund_due' ELSE payment_status END,
           status=CASE WHEN $2 AND payment_status='verified' THEN 'cancelled' ELSE status END,
           rejection_reason=CASE
             WHEN $2 THEN 'Reschedule rejected — full refund eligible (≥6h notice)'
             ELSE COALESCE(NULLIF(rejection_reason,''), 'Reschedule rejected — non-refundable (request made less than 6 hours before appointment)')
           END,
           updated_at=NOW()
         WHERE id=$1`,
        [appointmentId, refundEligible]
      );
    }
  } else {
    const err = new Error('decision must be approved or rejected');
    err.status = 400;
    throw err;
  }
  await audit(actor, 'appointment.reschedule.decide', { appointmentId, decision, window });
  return getAppointment(appointmentId, actor.role);
}

async function findAppointmentByCashfreeOrderId(orderId) {
  if (!orderId) return null;
  if (usingMemory) {
    return mem.appointments.find((a) => a.cashfree_order_id === orderId || a.cashfreeOrderId === orderId) || null;
  }
  const res = await query('SELECT * FROM appointments WHERE cashfree_order_id=$1 LIMIT 1', [orderId]);
  return res.rows[0] || null;
}

async function setCashfreeOrderId(appointmentId, orderId, orderNote) {
  const note = String(orderNote || '').slice(0, 250);
  if (usingMemory) {
    const a = mem.appointments.find((x) => x.id === appointmentId);
    if (a) {
      a.cashfree_order_id = orderId;
      a.cashfreeOrderId = orderId;
      a.cashfree_order_note = note;
      a.cashfreeOrderNote = note;
      a.payment_provider = 'cashfree';
    }
    return a;
  }
  await query(
    `UPDATE appointments SET cashfree_order_id=$2, cashfree_order_note=$3, payment_provider='cashfree', updated_at=NOW() WHERE id=$1`,
    [appointmentId, orderId, note]
  );
  return getAppointmentRaw(appointmentId);
}

/**
 * Idempotent: mark appointment paid via Cashfree, unlock Meet, create doctor_payouts row.
 */
async function settleCashfreePayment({
  appointmentId,
  orderId,
  cfPaymentId,
  platformFeePercent,
  actor,
}) {
  const { PLATFORM_FEE_PERCENT } = require('./config');
  const pct = platformFeePercent != null ? Number(platformFeePercent) : PLATFORM_FEE_PERCENT;
  let raw = appointmentId
    ? await getAppointmentRaw(appointmentId)
    : await findAppointmentByCashfreeOrderId(orderId);
  if (!raw && orderId) raw = await findAppointmentByCashfreeOrderId(orderId);
  if (!raw) {
    const err = new Error('Appointment not found for Cashfree order');
    err.status = 404;
    throw err;
  }

  const id = raw.id;
  const doctorId = raw.doctor_user_id || raw.doctorUserId;
  const gross = Number(raw.fee_amount != null ? raw.fee_amount : raw.feeAmount) || 0;
  // PLATFORM_FEE_PERCENT is whole percent (e.g. 15), never rely on live % for past bookings after snapshot
  const feePct = Number.isFinite(Number(pct)) ? Number(pct) : 15;
  const platformFee = Math.round((gross * feePct / 100) * 100) / 100;
  const net = Math.round((gross - platformFee) * 100) / 100;
  const alreadyPaid = (raw.payment_status || raw.paymentStatus) === 'verified';

  let meetLink = raw.meet_link || raw.meetLink || '';
  if (!meetLink && doctorId) {
    const doctor = await findUserById(doctorId);
    meetLink = doctor?.default_meet_url || '';
  }
  const meetReleasedAt = raw.meet_released_at || raw.meetReleasedAt || new Date().toISOString();

  if (usingMemory) {
    const a = mem.appointments.find((x) => x.id === id);
    if (a) {
      a.payment_status = 'verified';
      a.paymentStatus = 'verified';
      a.status = a.status === 'pending_payment' || a.status === 'under_verification' ? 'confirmed' : a.status;
      a.cashfree_order_id = orderId || a.cashfree_order_id;
      a.cf_payment_id = cfPaymentId || a.cf_payment_id || '';
      a.payment_provider = 'cashfree';
      a.utr_number = a.utr_number || cfPaymentId || '';
      a.meet_link = meetLink;
      a.meetLink = meetLink;
      a.meet_released_at = meetReleasedAt;
      a.meetReleasedAt = meetReleasedAt;
      // Snapshot fee split at payment time (immutable for this booking)
      if (a.gross_amount == null || a.payout_status === 'not_applicable' || !a.payout_status) {
        a.gross_amount = gross;
        a.platform_fee_percent = feePct;
        a.platform_fee_amount = platformFee;
        a.doctor_net_amount = net;
        a.payout_status = 'pending';
      }
    }
    const orderNoteMem = raw.cashfree_order_note || raw.cashfreeOrderNote || '';
    if (!mem.doctor_payouts.find((p) => p.appointment_id === id)) {
      mem.doctor_payouts.push({
        id: uid('payout'),
        appointment_id: id,
        doctor_id: doctorId,
        gross_amount: gross,
        platform_fee: platformFee,
        platform_fee_percent: feePct,
        doctor_net_amount: net,
        status: 'pending',
        payout_utr: '',
        paid_at: null,
        cf_payment_id: cfPaymentId || '',
        cashfree_order_id: orderId || raw.cashfree_order_id || '',
        cashfree_order_note: orderNoteMem,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
  } else {
    const orderNotePg = raw.cashfree_order_note || '';
    await query(
      `UPDATE appointments SET
         payment_status='verified',
         status=CASE WHEN status IN ('pending_payment','under_verification','unpaid') THEN 'confirmed' ELSE status END,
         cashfree_order_id=COALESCE($2, cashfree_order_id),
         cf_payment_id=COALESCE(NULLIF($3,''), cf_payment_id),
         payment_provider='cashfree',
         utr_number=CASE WHEN utr_number IS NULL OR utr_number='' THEN COALESCE($3,'') ELSE utr_number END,
         meet_link=CASE WHEN meet_link IS NULL OR meet_link='' THEN $4 ELSE meet_link END,
         meet_released_at=COALESCE(meet_released_at, $5::timestamptz),
         gross_amount=COALESCE(gross_amount, $6),
         platform_fee_percent=COALESCE(platform_fee_percent, $7),
         platform_fee_amount=COALESCE(platform_fee_amount, $8),
         doctor_net_amount=COALESCE(doctor_net_amount, $9),
         payout_status=CASE
           WHEN payout_status IS NULL OR payout_status='' OR payout_status='not_applicable' THEN 'pending'
           ELSE payout_status
         END,
         updated_at=NOW()
       WHERE id=$1`,
      [id, orderId || null, cfPaymentId || '', meetLink || '', meetReleasedAt, gross, feePct, platformFee, net]
    );
    await query(
      `INSERT INTO doctor_payouts (
         id, appointment_id, doctor_id, gross_amount, platform_fee, platform_fee_percent, doctor_net_amount,
         status, cf_payment_id, cashfree_order_id, cashfree_order_note
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'pending',$8,$9,$10)
       ON CONFLICT (appointment_id) DO NOTHING`,
      [
        uid('payout'),
        id,
        doctorId,
        gross,
        platformFee,
        feePct,
        net,
        cfPaymentId || '',
        orderId || raw.cashfree_order_id || '',
        orderNotePg,
      ]
    );
  }

  await audit(actor || { id: 'cashfree', role: 'system' }, 'payment.cashfree.settled', {
    appointmentId: id,
    orderId,
    cfPaymentId,
    alreadyPaid,
    gross,
    platformFee,
    net,
  });

  return getAppointment(id, 'patient');
}

function buildPayoutOrderNote(doctorName, doctorId, appointmentId, patientName, storedNote) {
  if (storedNote) return String(storedNote).slice(0, 250);
  return `Doctor: ${doctorName || 'Doctor'} (ID: ${doctorId || ''}) | Appt #${appointmentId || ''} | Patient: ${patientName || 'Patient'}`.slice(0, 250);
}

function doctorPayoutDestSummary(doc) {
  const dest = payoutDestination(doc || {}, { reveal: true });
  return {
    payoutMethod: dest.payoutMethod,
    upiId: dest.upiId,
    accountHolderName: dest.accountHolderName,
    bankAccountNumber: dest.bankAccountNumber,
    bankAccountMasked: dest.bankAccountMasked,
    ifscCode: dest.ifscCode,
    panNumber: dest.panNumber,
    payoutReady: dest.payoutReady,
    payoutLabel: dest.payoutMethod === 'bank'
      ? `${dest.accountHolderName || 'Account'} · ${dest.bankAccountMasked || '—'} · IFSC ${dest.ifscCode || '—'}`
      : `UPI ${dest.upiId || '—'}`,
  };
}

function isPendingPayoutStatus(status) {
  return normalizePayoutStatus(status) === 'pending' || normalizePayoutStatus(status) === 'processing';
}

function isSettledPayoutStatus(status) {
  return normalizePayoutStatus(status) === 'settled';
}

async function listPayoutsGrouped() {
  if (usingMemory) {
    const byDoctor = new Map();
    for (const p of mem.doctor_payouts) {
      const doc = await findUserById(p.doctor_id);
      const appt = mem.appointments.find((a) => a.id === p.appointment_id) || {};
      const patient = appt.patient_user_id ? await findUserById(appt.patient_user_id) : null;
      if (!byDoctor.has(p.doctor_id)) {
        const dest = doctorPayoutDestSummary(doc);
        byDoctor.set(p.doctor_id, {
          doctorId: p.doctor_id,
          doctorName: doc?.name || 'Doctor',
          upiId: dest.upiId,
          ...dest,
          unpaidCount: 0,
          paidCount: 0,
          grossTotal: 0,
          platformFeeTotal: 0,
          platformFeeEarned: 0,
          netPayable: 0,
          settledNet: 0,
          items: [],
        });
      }
      const g = byDoctor.get(p.doctor_id);
      const cashfreeOrderId = p.cashfree_order_id || appt.cashfree_order_id || '';
      const patientName = patient?.name || appt.patient_name || appt.patientName || '';
      const orderNote = buildPayoutOrderNote(
        doc?.name,
        p.doctor_id,
        p.appointment_id,
        patientName,
        p.cashfree_order_note || appt.cashfree_order_note
      );
      const status = normalizePayoutStatus(p.status);
      const item = {
        id: p.id,
        appointmentId: p.appointment_id,
        patientName,
        date: appt.date || null,
        grossAmount: Number(p.gross_amount),
        platformFeePercent: Number(p.platform_fee_percent != null ? p.platform_fee_percent : (appt.platform_fee_percent || 15)),
        platformFee: Number(p.platform_fee),
        doctorNetAmount: Number(p.doctor_net_amount),
        status,
        payoutStatus: status,
        payoutUtr: p.payout_utr || '',
        paidAt: p.paid_at || null,
        settledAt: p.paid_at || null,
        cashfreeOrderId,
        orderNote,
        cfPaymentId: p.cf_payment_id || '',
        createdAt: p.created_at,
      };
      g.items.push(item);
      g.platformFeeEarned += item.platformFee;
      if (isPendingPayoutStatus(status)) {
        g.unpaidCount += 1;
        g.grossTotal += item.grossAmount;
        g.platformFeeTotal += item.platformFee;
        g.netPayable += item.doctorNetAmount;
      } else if (isSettledPayoutStatus(status)) {
        g.paidCount += 1;
        g.settledNet += item.doctorNetAmount;
      }
    }
    return [...byDoctor.values()];
  }

  const res = await query(
    `SELECT p.*,
            u.name AS doctor_name,
            u.upi_id,
            u.payout_method,
            u.account_holder_name,
            u.bank_account_number,
            u.ifsc_code,
            u.pan_number,
            a.cashfree_order_id AS appt_cashfree_order_id,
            a.cashfree_order_note AS appt_cashfree_order_note,
            a.patient_name,
            a.date AS appt_date,
            a.platform_fee_percent AS appt_platform_fee_percent,
            pu.name AS patient_user_name
     FROM doctor_payouts p
     LEFT JOIN users u ON u.id = p.doctor_id
     LEFT JOIN appointments a ON a.id = p.appointment_id
     LEFT JOIN users pu ON pu.id = a.patient_user_id
     ORDER BY p.created_at DESC`
  );
  const byDoctor = new Map();
  for (const row of res.rows) {
    if (!byDoctor.has(row.doctor_id)) {
      const dest = doctorPayoutDestSummary({
        upi_id: row.upi_id,
        payout_method: row.payout_method,
        account_holder_name: row.account_holder_name,
        bank_account_number: row.bank_account_number,
        ifsc_code: row.ifsc_code,
        pan_number: row.pan_number,
      });
      byDoctor.set(row.doctor_id, {
        doctorId: row.doctor_id,
        doctorName: row.doctor_name || 'Doctor',
        upiId: dest.upiId,
        ...dest,
        unpaidCount: 0,
        paidCount: 0,
        grossTotal: 0,
        platformFeeTotal: 0,
        platformFeeEarned: 0,
        netPayable: 0,
        settledNet: 0,
        items: [],
      });
    }
    const g = byDoctor.get(row.doctor_id);
    const cashfreeOrderId = row.cashfree_order_id || row.appt_cashfree_order_id || '';
    const patientName = row.patient_user_name || row.patient_name || '';
    const orderNote = buildPayoutOrderNote(
      row.doctor_name,
      row.doctor_id,
      row.appointment_id,
      patientName,
      row.cashfree_order_note || row.appt_cashfree_order_note
    );
    const status = normalizePayoutStatus(row.status);
    const item = {
      id: row.id,
      appointmentId: row.appointment_id,
      patientName,
      date: row.appt_date
        ? (typeof row.appt_date === 'string' ? row.appt_date.slice(0, 10) : row.appt_date?.toISOString?.().slice(0, 10))
        : null,
      grossAmount: Number(row.gross_amount),
      platformFeePercent: Number(row.platform_fee_percent != null ? row.platform_fee_percent : (row.appt_platform_fee_percent || 15)),
      platformFee: Number(row.platform_fee),
      doctorNetAmount: Number(row.doctor_net_amount),
      status,
      payoutStatus: status,
      payoutUtr: row.payout_utr || '',
      paidAt: row.paid_at || null,
      settledAt: row.paid_at || null,
      cashfreeOrderId,
      orderNote,
      cfPaymentId: row.cf_payment_id || '',
      createdAt: row.created_at,
    };
    g.items.push(item);
    g.platformFeeEarned += item.platformFee;
    if (isPendingPayoutStatus(status)) {
      g.unpaidCount += 1;
      g.grossTotal += item.grossAmount;
      g.platformFeeTotal += item.platformFee;
      g.netPayable += item.doctorNetAmount;
    } else if (isSettledPayoutStatus(status)) {
      g.paidCount += 1;
      g.settledNet += item.doctorNetAmount;
    }
  }
  return [...byDoctor.values()];
}

async function settleDoctorPayouts(payoutIds, payoutUtr, actor) {
  const ids = Array.isArray(payoutIds) ? payoutIds.filter(Boolean) : [];
  const utr = String(payoutUtr || '').trim();
  if (!ids.length || !utr) {
    const err = new Error('payout_ids and payout_utr are required');
    err.status = 400;
    throw err;
  }
  const now = new Date().toISOString();
  if (usingMemory) {
    const apptIds = [];
    for (const p of mem.doctor_payouts) {
      if (ids.includes(p.id) && isPendingPayoutStatus(p.status)) {
        p.status = 'settled';
        p.payout_utr = utr;
        p.paid_at = now;
        p.updated_at = now;
        apptIds.push(p.appointment_id);
      }
    }
    for (const aid of apptIds) {
      const a = mem.appointments.find((x) => x.id === aid);
      if (a) {
        a.payout_status = 'settled';
        a.payout_utr = utr;
        a.settled_at = now;
      }
    }
  } else {
    const selected = await query(
      `SELECT id, appointment_id FROM doctor_payouts
       WHERE id = ANY($1::text[]) AND status IN ('pending','processing','paid')`,
      [ids]
    );
    await query(
      `UPDATE doctor_payouts
       SET status='settled', payout_utr=$2, paid_at=NOW(), updated_at=NOW()
       WHERE id = ANY($1::text[]) AND status IN ('pending','processing','paid')`,
      [ids, utr]
    );
    const apptIds = selected.rows.map((r) => r.appointment_id).filter(Boolean);
    if (apptIds.length) {
      await query(
        `UPDATE appointments
         SET payout_status='settled', payout_utr=$2, settled_at=NOW(), updated_at=NOW()
         WHERE id = ANY($1::text[])`,
        [apptIds, utr]
      );
    }
  }
  await audit(actor, 'payouts.settle', { payoutIds: ids, payoutUtr: utr });
  return listPayoutsGrouped();
}

async function listDoctorEarnings(doctorId) {
  const { PLATFORM_FEE_PERCENT } = require('./config');
  if (usingMemory) {
    const items = mem.doctor_payouts.filter((p) => p.doctor_id === doctorId);
    const mapped = items.map((p) => {
      const appt = mem.appointments.find((a) => a.id === p.appointment_id) || {};
      const status = normalizePayoutStatus(p.status);
      return {
        id: p.id,
        appointmentId: p.appointment_id,
        patientName: appt.patient_name || appt.patientName || 'Patient',
        date: appt.date || null,
        grossAmount: Number(p.gross_amount),
        platformFeePercent: Number(p.platform_fee_percent != null ? p.platform_fee_percent : (appt.platform_fee_percent || PLATFORM_FEE_PERCENT)),
        platformFee: Number(p.platform_fee),
        doctorNetAmount: Number(p.doctor_net_amount),
        status,
        payoutStatus: status,
        payoutUtr: p.payout_utr || '',
        paidAt: p.paid_at || null,
        settledAt: p.paid_at || null,
        createdAt: p.created_at,
      };
    });
    const pending = mapped.filter((p) => isPendingPayoutStatus(p.status));
    const settled = mapped.filter((p) => isSettledPayoutStatus(p.status));
    const pendingNet = pending.reduce((s, p) => s + p.doctorNetAmount, 0);
    const settledNet = settled.reduce((s, p) => s + p.doctorNetAmount, 0);
    return {
      totalEarned: pendingNet + settledNet,
      pendingCount: pending.length,
      settledCount: settled.length,
      pendingNet,
      settledNet,
      platformFeePercentDefault: PLATFORM_FEE_PERCENT,
      items: mapped,
    };
  }
  const res = await query(
    `SELECT p.*,
            a.patient_name,
            a.date AS appt_date,
            a.platform_fee_percent AS appt_platform_fee_percent,
            pu.name AS patient_user_name
     FROM doctor_payouts p
     LEFT JOIN appointments a ON a.id = p.appointment_id
     LEFT JOIN users pu ON pu.id = a.patient_user_id
     WHERE p.doctor_id=$1
     ORDER BY p.created_at DESC`,
    [doctorId]
  );
  const items = res.rows.map((row) => {
    const status = normalizePayoutStatus(row.status);
    return {
      id: row.id,
      appointmentId: row.appointment_id,
      patientName: row.patient_user_name || row.patient_name || 'Patient',
      date: row.appt_date
        ? (typeof row.appt_date === 'string' ? row.appt_date.slice(0, 10) : row.appt_date?.toISOString?.().slice(0, 10))
        : null,
      grossAmount: Number(row.gross_amount),
      platformFeePercent: Number(row.platform_fee_percent != null ? row.platform_fee_percent : (row.appt_platform_fee_percent || PLATFORM_FEE_PERCENT)),
      platformFee: Number(row.platform_fee),
      doctorNetAmount: Number(row.doctor_net_amount),
      status,
      payoutStatus: status,
      payoutUtr: row.payout_utr || '',
      paidAt: row.paid_at || null,
      settledAt: row.paid_at || null,
      createdAt: row.created_at,
    };
  });
  const pending = items.filter((p) => isPendingPayoutStatus(p.status));
  const settled = items.filter((p) => isSettledPayoutStatus(p.status));
  const pendingNet = pending.reduce((s, p) => s + p.doctorNetAmount, 0);
  const settledNet = settled.reduce((s, p) => s + p.doctorNetAmount, 0);
  return {
    totalEarned: pendingNet + settledNet,
    pendingCount: pending.length,
    settledCount: settled.length,
    pendingNet,
    settledNet,
    platformFeePercentDefault: PLATFORM_FEE_PERCENT,
    items,
  };
}

function phoneDigits(phone) {
  return String(phone || '').replace(/\D/g, '');
}

async function findUserByPhone(phoneE164) {
  const digits = phoneDigits(phoneE164);
  if (!digits) return null;
  const variants = new Set([digits]);
  if (digits.length === 12 && digits.startsWith('91')) variants.add(digits.slice(2));
  if (digits.length === 10) variants.add(`91${digits}`);
  if (usingMemory) {
    return mem.users.find((u) => {
      const d = phoneDigits(u.phone);
      return d && (variants.has(d) || variants.has(d.slice(-10)));
    }) || null;
  }
  const res = await query(
    `SELECT * FROM users
     WHERE regexp_replace(COALESCE(phone,''), '\\D', '', 'g') = ANY($1::text[])
        OR right(regexp_replace(COALESCE(phone,''), '\\D', '', 'g'), 10) = ANY(
             SELECT right(x, 10) FROM unnest($1::text[]) AS x
           )
     LIMIT 1`,
    [Array.from(variants)]
  );
  return res.rows[0] || null;
}

function hashOtp(otpCode, salt) {
  return crypto.createHash('sha256').update(`${salt}:${otpCode}`).digest('hex');
}

function generateOtpCode() {
  return String(crypto.randomInt(100000, 1000000));
}

async function createPhoneOtp(phoneE164) {
  const salt = crypto.randomBytes(16).toString('hex');
  const otpCode = generateOtpCode();
  const otp_hash = `${salt}$${hashOtp(otpCode, salt)}`;
  const now = new Date();
  const row = {
    id: uid('otp'),
    phone_e164: phoneE164,
    otp_hash,
    expires_at: new Date(now.getTime() + 5 * 60 * 1000).toISOString(),
    attempts: 0,
    last_sent_at: now.toISOString(),
    verified_at: null,
    created_at: now.toISOString(),
  };
  if (usingMemory) {
    mem.phone_otps.push(row);
    return { row, otpCode };
  }
  await query(
    `INSERT INTO phone_otps (id, phone_e164, otp_hash, expires_at, attempts, last_sent_at, verified_at)
     VALUES ($1,$2,$3,$4,0,$5,NULL)`,
    [row.id, row.phone_e164, row.otp_hash, row.expires_at, row.last_sent_at]
  );
  return { row, otpCode };
}

async function getLatestPhoneOtp(phoneE164) {
  if (usingMemory) {
    return mem.phone_otps
      .filter((o) => o.phone_e164 === phoneE164)
      .sort((a, b) => new Date(b.last_sent_at) - new Date(a.last_sent_at))[0] || null;
  }
  const res = await query(
    `SELECT * FROM phone_otps WHERE phone_e164=$1 ORDER BY last_sent_at DESC LIMIT 1`,
    [phoneE164]
  );
  return res.rows[0] || null;
}

async function countPhoneOtpsSince(phoneE164, sinceIso) {
  if (usingMemory) {
    return mem.phone_otps.filter(
      (o) => o.phone_e164 === phoneE164 && new Date(o.last_sent_at) >= new Date(sinceIso)
    ).length;
  }
  const res = await query(
    `SELECT COUNT(*)::int AS c FROM phone_otps WHERE phone_e164=$1 AND last_sent_at >= $2`,
    [phoneE164, sinceIso]
  );
  return res.rows[0]?.c || 0;
}

async function logAbdmCallback({ requestId, path, method, meta }) {
  const row = {
    id: usingMemory ? uid('abdmlog') : undefined,
    request_id: requestId || '',
    path: path || '',
    method: method || 'POST',
    meta: meta || {},
    created_at: new Date().toISOString(),
  };
  if (usingMemory) {
    mem.abdm_callback_logs.push(row);
    if (mem.abdm_callback_logs.length > 500) mem.abdm_callback_logs.shift();
    return row;
  }
  await query(
    `INSERT INTO abdm_callback_logs (request_id, path, method, meta)
     VALUES ($1,$2,$3,$4::jsonb)`,
    [row.request_id, row.path, row.method, JSON.stringify(row.meta)]
  );
  return row;
}

function mapDoctorMedicine(row) {
  if (!row) return null;
  return {
    id: row.id,
    doctorId: row.doctor_id,
    brandName: row.brand_name || '',
    genericName: row.generic_name || '',
    strength: row.strength || '',
    form: row.form || 'Tab',
    defaultDosage: row.default_dosage || '',
    defaultTiming: row.default_timing || '',
    defaultInstructions: row.default_instructions || '',
    usageCount: Number(row.usage_count || 0),
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || null,
  };
}

async function listDoctorMedicines(doctorId) {
  if (usingMemory) {
    return mem.doctor_medicines
      .filter((m) => m.doctor_id === doctorId)
      .sort((a, b) => Number(b.usage_count || 0) - Number(a.usage_count || 0))
      .map(mapDoctorMedicine);
  }
  const res = await query(
    `SELECT * FROM doctor_medicines WHERE doctor_id=$1 ORDER BY usage_count DESC, brand_name ASC`,
    [doctorId]
  );
  return res.rows.map(mapDoctorMedicine);
}

async function upsertDoctorMedicine(doctorId, input) {
  const brand = String(input.brandName || input.brand_name || input.brand || '').trim();
  if (!brand) {
    const err = new Error('brandName is required');
    err.status = 400;
    throw err;
  }
  const row = {
    id: input.id || uid('dmed'),
    doctor_id: doctorId,
    brand_name: brand,
    generic_name: String(input.genericName || input.generic_name || input.generic || '').trim(),
    strength: String(input.strength || '').trim(),
    form: String(input.form || 'Tab').trim() || 'Tab',
    default_dosage: String(input.defaultDosage || input.default_dosage || input.defaultDose || '').trim(),
    default_timing: String(input.defaultTiming || input.default_timing || '').trim(),
    default_instructions: String(input.defaultInstructions || input.default_instructions || '').trim(),
    usage_count: Number(input.usageCount || input.usage_count || 0),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  if (usingMemory) {
    const i = mem.doctor_medicines.findIndex((m) => m.id === row.id && m.doctor_id === doctorId);
    if (i >= 0) {
      mem.doctor_medicines[i] = { ...mem.doctor_medicines[i], ...row, created_at: mem.doctor_medicines[i].created_at };
      return mapDoctorMedicine(mem.doctor_medicines[i]);
    }
    // Dedupe by brand+strength+form
    const j = mem.doctor_medicines.findIndex((m) =>
      m.doctor_id === doctorId
      && String(m.brand_name).toLowerCase() === brand.toLowerCase()
      && String(m.strength || '') === row.strength
      && String(m.form || '') === row.form);
    if (j >= 0) {
      mem.doctor_medicines[j] = { ...mem.doctor_medicines[j], ...row, id: mem.doctor_medicines[j].id };
      return mapDoctorMedicine(mem.doctor_medicines[j]);
    }
    mem.doctor_medicines.push(row);
    return mapDoctorMedicine(row);
  }
  if (input.id) {
    await query(
      `UPDATE doctor_medicines SET
         brand_name=$3, generic_name=$4, strength=$5, form=$6,
         default_dosage=$7, default_timing=$8, default_instructions=$9, updated_at=NOW()
       WHERE id=$1 AND doctor_id=$2`,
      [row.id, doctorId, row.brand_name, row.generic_name, row.strength, row.form,
        row.default_dosage, row.default_timing, row.default_instructions]
    );
  } else {
    const existing = await query(
      `SELECT id FROM doctor_medicines
       WHERE doctor_id=$1 AND lower(brand_name)=lower($2) AND strength=$3 AND form=$4 LIMIT 1`,
      [doctorId, brand, row.strength, row.form]
    );
    if (existing.rows.length) {
      row.id = existing.rows[0].id;
      await query(
        `UPDATE doctor_medicines SET
           generic_name=$3, default_dosage=$4, default_timing=$5, default_instructions=$6, updated_at=NOW()
         WHERE id=$1 AND doctor_id=$2`,
        [row.id, doctorId, row.generic_name, row.default_dosage, row.default_timing, row.default_instructions]
      );
    } else {
      await query(
        `INSERT INTO doctor_medicines (
           id, doctor_id, brand_name, generic_name, strength, form,
           default_dosage, default_timing, default_instructions, usage_count
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [row.id, doctorId, row.brand_name, row.generic_name, row.strength, row.form,
          row.default_dosage, row.default_timing, row.default_instructions, 0]
      );
    }
  }
  const res = await query(`SELECT * FROM doctor_medicines WHERE id=$1`, [row.id]);
  return mapDoctorMedicine(res.rows[0]);
}

async function bumpDoctorMedicineUsage(doctorId, medicineId) {
  if (usingMemory) {
    const m = mem.doctor_medicines.find((x) => x.id === medicineId && x.doctor_id === doctorId);
    if (m) m.usage_count = Number(m.usage_count || 0) + 1;
    return mapDoctorMedicine(m);
  }
  await query(
    `UPDATE doctor_medicines SET usage_count = usage_count + 1, updated_at=NOW()
     WHERE id=$1 AND doctor_id=$2`,
    [medicineId, doctorId]
  );
  const res = await query(`SELECT * FROM doctor_medicines WHERE id=$1`, [medicineId]);
  return mapDoctorMedicine(res.rows[0]);
}

async function deleteDoctorMedicine(doctorId, medicineId) {
  if (usingMemory) {
    const before = mem.doctor_medicines.length;
    mem.doctor_medicines = mem.doctor_medicines.filter((m) => !(m.id === medicineId && m.doctor_id === doctorId));
    return before !== mem.doctor_medicines.length;
  }
  const res = await query(`DELETE FROM doctor_medicines WHERE id=$1 AND doctor_id=$2`, [medicineId, doctorId]);
  return res.rowCount > 0;
}

async function verifyAndConsumePhoneOtp(phoneE164, otpCode) {
  const latest = await getLatestPhoneOtp(phoneE164);
  if (!latest) {
    const err = new Error('No OTP found for this number — request a new code');
    err.status = 400;
    throw err;
  }
  if (latest.verified_at) {
    const err = new Error('OTP already used — request a new code');
    err.status = 400;
    throw err;
  }
  if (new Date(latest.expires_at) < new Date()) {
    const err = new Error('OTP expired — request a new code');
    err.status = 400;
    throw err;
  }
  if (Number(latest.attempts) >= 5) {
    const err = new Error('Too many incorrect attempts — request a new code');
    err.status = 429;
    throw err;
  }

  const [salt, digest] = String(latest.otp_hash || '').split('$');
  const ok = salt && digest && hashOtp(String(otpCode || '').trim(), salt) === digest;

  if (!ok) {
    const attempts = Number(latest.attempts || 0) + 1;
    if (usingMemory) {
      latest.attempts = attempts;
    } else {
      await query(`UPDATE phone_otps SET attempts=$2 WHERE id=$1`, [latest.id, attempts]);
    }
    const err = new Error('Incorrect OTP');
    err.status = 401;
    err.attemptsLeft = Math.max(0, 5 - attempts);
    throw err;
  }

  const verifiedAt = new Date().toISOString();
  if (usingMemory) {
    latest.verified_at = verifiedAt;
  } else {
    await query(`UPDATE phone_otps SET verified_at=$2, attempts=attempts WHERE id=$1`, [latest.id, verifiedAt]);
  }
  return { phone_e164: phoneE164, verified_at: verifiedAt, otpId: latest.id };
}

/**
 * Atomically reserve one Places API call against the monthly free-tier cap.
 * @param {'text_search'|'place_details'|'photo_media'} kind
 * @returns {Promise<boolean>} true if call is allowed and counter incremented
 */
async function consumePlacesQuota(kind) {
  const {
    PLACES_MAX_SEARCH_PER_MONTH,
    PLACES_MAX_DETAILS_PER_MONTH,
    PLACES_MAX_PHOTOS_PER_MONTH,
  } = require('./config');
  const caps = {
    text_search: PLACES_MAX_SEARCH_PER_MONTH,
    place_details: PLACES_MAX_DETAILS_PER_MONTH,
    photo_media: PLACES_MAX_PHOTOS_PER_MONTH,
  };
  const colMap = {
    text_search: 'text_search_count',
    place_details: 'place_details_count',
    photo_media: 'photo_media_count',
  };
  const col = colMap[kind];
  const cap = Number(caps[kind] || 0);
  if (!col || !(cap > 0)) return false;
  const month = (() => {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  })();

  if (usingMemory) {
    const row = mem.google_places_usage[month] || {
      month_key: month,
      text_search_count: 0,
      place_details_count: 0,
      photo_media_count: 0,
    };
    if (Number(row[col] || 0) >= cap) {
      mem.google_places_usage[month] = row;
      return false;
    }
    row[col] = Number(row[col] || 0) + 1;
    mem.google_places_usage[month] = row;
    return true;
  }

  await query(
    `INSERT INTO google_places_usage (month_key, text_search_count, place_details_count, photo_media_count)
     VALUES ($1, 0, 0, 0)
     ON CONFLICT (month_key) DO NOTHING`,
    [month]
  );
  const res = await query(
    `UPDATE google_places_usage
     SET ${col} = ${col} + 1, updated_at = NOW()
     WHERE month_key = $1 AND ${col} < $2
     RETURNING ${col}`,
    [month, cap]
  );
  return !!(res.rows && res.rows[0]);
}

async function getPlacesUsageSnapshot() {
  const month = (() => {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  })();
  const {
    PLACES_MAX_SEARCH_PER_MONTH,
    PLACES_MAX_DETAILS_PER_MONTH,
    PLACES_MAX_PHOTOS_PER_MONTH,
  } = require('./config');
  const empty = {
    monthKey: month,
    textSearchCount: 0,
    placeDetailsCount: 0,
    photoMediaCount: 0,
    caps: {
      search: PLACES_MAX_SEARCH_PER_MONTH,
      details: PLACES_MAX_DETAILS_PER_MONTH,
      photos: PLACES_MAX_PHOTOS_PER_MONTH,
    },
  };
  if (usingMemory) {
    const row = mem.google_places_usage[month] || {};
    return {
      ...empty,
      textSearchCount: Number(row.text_search_count || 0),
      placeDetailsCount: Number(row.place_details_count || 0),
      photoMediaCount: Number(row.photo_media_count || 0),
    };
  }
  const res = await query('SELECT * FROM google_places_usage WHERE month_key=$1 LIMIT 1', [month]);
  const row = res.rows[0];
  if (!row) return empty;
  return {
    ...empty,
    textSearchCount: Number(row.text_search_count || 0),
    placeDetailsCount: Number(row.place_details_count || 0),
    photoMediaCount: Number(row.photo_media_count || 0),
  };
}

module.exports = {
  initDb,
  useMemory,
  findUserByEmail,
  findUserByGoogleSub,
  findUserByLogin,
  findUserById,
  findUserByUsername,
  findUserByPhone,
  createUser,
  resolveJoinByToken,
  ensureJoinCredentials,
  createPhoneOtp,
  getLatestPhoneOtp,
  countPhoneOtpsSince,
  verifyAndConsumePhoneOtp,
  logAbdmCallback,
  listPendingDoctors,
  listApprovedDoctorsForCoordinator,
  findDoctorByWelcomeToken,
  setDoctorApproval,
  updateWelcomeKit,
  welcomeKitPublicPayload,
  doctorPublicBookingUrl,
  publicUser,
  publicDoctorCard,
  listDoctors,
  updateUser,
  consumePlacesQuota,
  getPlacesUsageSnapshot,
  createConsent,
  hasConsent,
  listUserConsents,
  savePushSubscription,
  deletePushSubscription,
  listPushSubscriptions,
  linkCoordinator,
  listDoctorCoordinators,
  listCoordinatorDoctors,
  doctorAllowsCoordinator,
  buildUpiIntent,
  audit,
  getClinicState,
  putClinicState,
  listAppointments,
  getAppointment,
  getAppointmentRaw,
  createBooking,
  submitPayment,
  decidePayment,
  checkIn,
  setDelay,
  releaseMeet,
  upsertAppointment,
  patchAppointment,
  listBookingRequests,
  upsertBookingRequest,
  patchBookingRequest,
  savePrescription,
  getLatestPrescriptionForAppointment,
  requestReschedule,
  decideReschedule,
  hoursUntilAppointment,
  findAppointmentByCashfreeOrderId,
  setCashfreeOrderId,
  settleCashfreePayment,
  listPayoutsGrouped,
  settleDoctorPayouts,
  listDoctorEarnings,
  listDoctorMedicines,
  upsertDoctorMedicine,
  bumpDoctorMedicineUsage,
  deleteDoctorMedicine,
  uid,
  bookingRef,
};
