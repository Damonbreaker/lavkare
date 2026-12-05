'use strict';

const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const { DATABASE_URL } = require('./config');

/** In-memory fallback when DATABASE_URL is unset (local smoke tests only). */
const mem = {
  users: [],
  appointments: [],
  booking_requests: [],
  prescriptions: [],
  clinic_state: null,
  audit_events: [],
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
      status TEXT NOT NULL DEFAULT 'upcoming',
      payment_status TEXT NOT NULL DEFAULT 'unpaid',
      fee_amount INT DEFAULT 0,
      utr_number TEXT DEFAULT '',
      payment_screenshot_url TEXT DEFAULT '',
      meet_link TEXT DEFAULT '',
      has_reports BOOLEAN DEFAULT FALSE,
      labs JSONB DEFAULT '[]'::jsonb,
      report_note TEXT DEFAULT '',
      checked_in_status TEXT DEFAULT 'not_arrived',
      checked_in_at TEXT DEFAULT '',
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
  `);
}

function uid(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

async function seedUsersCommon(upsert) {
  const demos = [
    { email: 'doctor@lavkare.in', password: 'demo123', name: 'Dr. Ananya Mehra', role: 'doctor' },
    { email: 'coordinator@lavkare.in', password: 'demo123', name: 'Riya Coordinator', role: 'coordinator' },
    { email: 'patient@lavkare.in', password: 'demo123', name: 'Priya Sharma', role: 'patient' },
  ];
  for (const d of demos) {
    const hash = await bcrypt.hash(d.password, 10);
    await upsert({ ...d, id: uid('user'), password_hash: hash });
  }
}

async function seedMemory() {
  if (mem.users.length) return;
  await seedUsersCommon(async (u) => {
    if (!mem.users.find((x) => x.email === u.email)) mem.users.push(u);
  });
  mem.clinic_state = {
    doctorName: 'Dr. Ananya Mehra',
    doctorId: 'LK-DOC-8492',
    doctorStatus: 'available',
    slotCapacity: 15,
    consultationFees: { online: 500, inClinic: 400 },
    upi: { id: 'drmehra@okaxis', qrCodeDataUrl: '' },
    notification: null,
    updatedAt: Date.now(),
  };
  const t = todayISO();
  mem.appointments = [
    {
      id: 'apt-1', patientName: 'Kiran Singh', age: 37, gender: 'M', weight: 74,
      chiefComplaint: 'Fever, cough', date: t, time: '10:30', mode: 'In-Clinic', status: 'upcoming',
      paymentStatus: 'pending_verification', feeAmount: 400, utrNumber: '893457120999',
      paymentScreenshotUrl: '', checkedInStatus: 'waiting_room',
      checkedInAt: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    },
    {
      id: 'apt-2', patientName: 'Pooja Nair', age: 29, gender: 'F', weight: 57,
      chiefComplaint: 'Migraine follow-up', date: t, time: '11:00', mode: 'Online Video', status: 'upcoming',
      paymentStatus: 'verified', feeAmount: 500, utrNumber: '992176345002',
      paymentScreenshotUrl: '', checkedInStatus: 'not_arrived', checkedInAt: '',
    },
    {
      id: 'apt-3', patientName: 'Rakesh Tiwari', age: 46, gender: 'M', weight: 82,
      chiefComplaint: 'BP review', date: t, time: '11:30', mode: 'In-Clinic', status: 'upcoming',
      paymentStatus: 'pending_verification', feeAmount: 400, utrNumber: '731009254220',
      paymentScreenshotUrl: '', checkedInStatus: 'not_arrived', checkedInAt: '',
    },
  ];
  mem.booking_requests = [
    {
      id: uid('req'), patientName: 'Aditi Chauhan', age: 32, gender: 'F', phone: '+91 9810011122',
      mode: 'Online', preferredDate: t, preferredTime: '12:00',
      paymentNote: 'UTR Pending Doctor Check',
      reportStatus: 'Reports Verified (Genuine & Readable)', reportsMeta: 'CBC + Thyroid Panel (2 files)',
      status: 'incoming',
    },
    {
      id: uid('req'), patientName: 'Mohit Arora', age: 41, gender: 'M', phone: '+91 9899044455',
      mode: 'In-Clinic', preferredDate: t, preferredTime: '10:45',
      paymentNote: 'Fee Verified by Doctor',
      reportStatus: 'Blurry / Re-upload Needed', reportsMeta: 'Single image report',
      status: 'incoming',
    },
  ];
}

async function seedPostgres() {
  const existing = await query('SELECT id FROM users LIMIT 1');
  if (!existing.rows.length) {
    await seedUsersCommon(async (u) => {
      await query(
        `INSERT INTO users (id, email, password_hash, name, role) VALUES ($1,$2,$3,$4,$5)
         ON CONFLICT (email) DO NOTHING`,
        [u.id, u.email, u.password_hash, u.name, u.role]
      );
    });
  }
  const cs = await query('SELECT id FROM clinic_state WHERE id = 1');
  if (!cs.rows.length) {
    await query(
      `INSERT INTO clinic_state (id, doctor_name, doctor_id, doctor_status, slot_capacity, online_fee, in_clinic_fee, upi_id, payload)
       VALUES (1, $1, $2, 'available', 15, 500, 400, $3, $4::jsonb)`,
      ['Dr. Ananya Mehra', 'LK-DOC-8492', 'drmehra@okaxis', JSON.stringify({})]
    );
  }
  const ap = await query('SELECT id FROM appointments LIMIT 1');
  if (!ap.rows.length) {
    await seedMemory();
    for (const a of mem.appointments) {
      await insertAppointmentPg(a);
    }
    for (const r of mem.booking_requests) {
      await insertBookingPg(r);
    }
    mem.appointments = [];
    mem.booking_requests = [];
  }
}

function mapApptRow(r) {
  return {
    id: r.id,
    patientName: r.patient_name,
    age: r.age,
    gender: r.gender,
    weight: r.weight != null ? Number(r.weight) : 0,
    chiefComplaint: r.chief_complaint,
    date: typeof r.date === 'string' ? r.date.slice(0, 10) : r.date?.toISOString?.().slice(0, 10) || r.date,
    time: r.time,
    mode: r.mode,
    status: r.status,
    paymentStatus: r.payment_status,
    feeAmount: r.fee_amount,
    utrNumber: r.utr_number,
    paymentScreenshotUrl: r.payment_screenshot_url,
    meetLink: r.meet_link,
    hasReports: r.has_reports,
    labs: r.labs || [],
    reportNote: r.report_note,
    checkedInStatus: r.checked_in_status,
    checkedInAt: r.checked_in_at,
    ...(r.data || {}),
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
    preferredDate: typeof r.preferred_date === 'string' ? r.preferred_date.slice(0, 10) : r.preferred_date?.toISOString?.().slice(0, 10) || r.preferred_date,
    preferredTime: r.preferred_time,
    paymentNote: r.payment_note,
    reportStatus: r.report_status,
    reportsMeta: r.reports_meta,
    status: r.status,
    ...(r.data || {}),
  };
}

async function insertAppointmentPg(a) {
  await query(
    `INSERT INTO appointments (
      id, patient_name, age, gender, weight, chief_complaint, date, time, mode, status,
      payment_status, fee_amount, utr_number, payment_screenshot_url, meet_link, has_reports,
      labs, report_note, checked_in_status, checked_in_at, data
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18,$19,$20,$21::jsonb)
    ON CONFLICT (id) DO NOTHING`,
    [
      a.id, a.patientName, a.age || null, a.gender || null, a.weight || null, a.chiefComplaint || '',
      a.date, a.time, a.mode, a.status || 'upcoming', a.paymentStatus || 'unpaid', a.feeAmount || 0,
      a.utrNumber || '', a.paymentScreenshotUrl || '', a.meetLink || '', !!a.hasReports,
      JSON.stringify(a.labs || []), a.reportNote || '', a.checkedInStatus || 'not_arrived', a.checkedInAt || '',
      JSON.stringify({}),
    ]
  );
}

async function insertBookingPg(r) {
  await query(
    `INSERT INTO booking_requests (
      id, patient_name, age, gender, phone, mode, preferred_date, preferred_time,
      payment_note, report_status, reports_meta, status, data
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)
    ON CONFLICT (id) DO NOTHING`,
    [
      r.id, r.patientName, r.age || null, r.gender || null, r.phone || '', r.mode,
      r.preferredDate || null, r.preferredTime || null, r.paymentNote || '',
      r.reportStatus || '', r.reportsMeta || '', r.status || 'incoming', JSON.stringify({}),
    ]
  );
}

async function findUserByEmail(email) {
  if (usingMemory) return mem.users.find((u) => u.email.toLowerCase() === String(email).toLowerCase()) || null;
  const res = await query('SELECT * FROM users WHERE lower(email) = lower($1) LIMIT 1', [email]);
  return res.rows[0] || null;
}

async function audit(actor, action, meta = {}) {
  if (usingMemory) {
    mem.audit_events.push({ actor_id: actor?.id, actor_role: actor?.role, action, meta, created_at: new Date().toISOString() });
    return;
  }
  await query(
    `INSERT INTO audit_events (actor_id, actor_role, action, meta) VALUES ($1,$2,$3,$4::jsonb)`,
    [actor?.id || null, actor?.role || null, action, JSON.stringify(meta)]
  );
}

async function getClinicState() {
  if (usingMemory) return { ...mem.clinic_state, appointments: mem.appointments };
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
    appointments: ap.rows.map(mapApptRow),
    ...(row.payload || {}),
  };
}

async function putClinicState(patch, actor) {
  if (usingMemory) {
    mem.clinic_state = { ...mem.clinic_state, ...patch, updatedAt: Date.now() };
    if (Array.isArray(patch.appointments)) mem.appointments = patch.appointments;
    await audit(actor, 'clinic_state.put', { keys: Object.keys(patch) });
    return getClinicState();
  }
  const current = await getClinicState();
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
  if (Array.isArray(patch.appointments)) {
    for (const a of patch.appointments) {
      await query(
        `INSERT INTO appointments (
          id, patient_name, age, gender, weight, chief_complaint, date, time, mode, status,
          payment_status, fee_amount, utr_number, payment_screenshot_url, meet_link, has_reports,
          labs, report_note, checked_in_status, checked_in_at, data, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18,$19,$20,$21::jsonb,NOW())
        ON CONFLICT (id) DO UPDATE SET
          patient_name=EXCLUDED.patient_name, age=EXCLUDED.age, gender=EXCLUDED.gender, weight=EXCLUDED.weight,
          chief_complaint=EXCLUDED.chief_complaint, date=EXCLUDED.date, time=EXCLUDED.time, mode=EXCLUDED.mode,
          status=EXCLUDED.status, payment_status=EXCLUDED.payment_status, fee_amount=EXCLUDED.fee_amount,
          utr_number=EXCLUDED.utr_number, payment_screenshot_url=EXCLUDED.payment_screenshot_url,
          meet_link=EXCLUDED.meet_link, has_reports=EXCLUDED.has_reports, labs=EXCLUDED.labs,
          report_note=EXCLUDED.report_note, checked_in_status=EXCLUDED.checked_in_status,
          checked_in_at=EXCLUDED.checked_in_at, updated_at=NOW()`,
        [
          a.id, a.patientName, a.age || null, a.gender || null, a.weight || null, a.chiefComplaint || '',
          a.date, a.time, a.mode, a.status || 'upcoming', a.paymentStatus || 'unpaid', a.feeAmount || 0,
          a.utrNumber || '', a.paymentScreenshotUrl || '', a.meetLink || '', !!a.hasReports,
          JSON.stringify(a.labs || []), a.reportNote || '', a.checkedInStatus || 'not_arrived', a.checkedInAt || '',
          JSON.stringify({}),
        ]
      );
    }
  }
  await audit(actor, 'clinic_state.put', { keys: Object.keys(patch) });
  return getClinicState();
}

async function listAppointments() {
  if (usingMemory) return [...mem.appointments];
  const res = await query('SELECT * FROM appointments ORDER BY date, time');
  return res.rows.map(mapApptRow);
}

async function upsertAppointment(a, actor) {
  if (!a.id) a.id = uid('apt');
  if (usingMemory) {
    const i = mem.appointments.findIndex((x) => x.id === a.id);
    if (i >= 0) mem.appointments[i] = { ...mem.appointments[i], ...a };
    else mem.appointments.push(a);
    await audit(actor, 'appointment.upsert', { id: a.id });
    return a;
  }
  await insertAppointmentPg(a);
  await query(
    `UPDATE appointments SET
      patient_name=$2, age=$3, gender=$4, weight=$5, chief_complaint=$6, date=$7, time=$8, mode=$9, status=$10,
      payment_status=$11, fee_amount=$12, utr_number=$13, payment_screenshot_url=$14, meet_link=$15, has_reports=$16,
      labs=$17::jsonb, report_note=$18, checked_in_status=$19, checked_in_at=$20, updated_at=NOW()
     WHERE id=$1`,
    [
      a.id, a.patientName, a.age || null, a.gender || null, a.weight || null, a.chiefComplaint || '',
      a.date, a.time, a.mode, a.status || 'upcoming', a.paymentStatus || 'unpaid', a.feeAmount || 0,
      a.utrNumber || '', a.paymentScreenshotUrl || '', a.meetLink || '', !!a.hasReports,
      JSON.stringify(a.labs || []), a.reportNote || '', a.checkedInStatus || 'not_arrived', a.checkedInAt || '',
    ]
  );
  await audit(actor, 'appointment.upsert', { id: a.id });
  return a;
}

async function patchAppointment(id, patch, actor) {
  if (usingMemory) {
    const i = mem.appointments.findIndex((x) => x.id === id);
    if (i < 0) return null;
    mem.appointments[i] = { ...mem.appointments[i], ...patch };
    await audit(actor, 'appointment.patch', { id, keys: Object.keys(patch) });
    return mem.appointments[i];
  }
  const existing = await query('SELECT * FROM appointments WHERE id=$1', [id]);
  if (!existing.rows.length) return null;
  const a = { ...mapApptRow(existing.rows[0]), ...patch, id };
  await upsertAppointment(a, actor);
  return a;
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
  await insertBookingPg(r);
  await query(
    `UPDATE booking_requests SET
      patient_name=$2, age=$3, gender=$4, phone=$5, mode=$6, preferred_date=$7, preferred_time=$8,
      payment_note=$9, report_status=$10, reports_meta=$11, status=$12, updated_at=NOW()
     WHERE id=$1`,
    [
      r.id, r.patientName, r.age || null, r.gender || null, r.phone || '', r.mode,
      r.preferredDate || null, r.preferredTime || null, r.paymentNote || '',
      r.reportStatus || '', r.reportsMeta || '', r.status || 'incoming',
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

module.exports = {
  initDb,
  useMemory,
  findUserByEmail,
  audit,
  getClinicState,
  putClinicState,
  listAppointments,
  upsertAppointment,
  patchAppointment,
  listBookingRequests,
  upsertBookingRequest,
  patchBookingRequest,
  savePrescription,
  uid,
};
