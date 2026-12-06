'use strict';

const express = require('express');
const db = require('../db');
const push = require('../push');
const { POLICY_VERSION } = require('../config');
const { authRequired, requireRoles, requireApprovedDoctor, clientMeta } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();
const bookLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 15,
  keyFn: (req) => `book:${req.user?.id || req.ip || 'anon'}`,
});
const payLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  keyFn: (req) => `pay:${req.user?.id || req.ip || 'anon'}`,
});

async function checkInNotifyTargets(doctorUserId) {
  const targets = new Set();
  const doctor = await db.findUserById(doctorUserId);
  if (doctor?.is_self_coordinator !== false) targets.add(doctorUserId);
  const coords = await db.listDoctorCoordinators(doctorUserId);
  for (const c of coords) {
    if (c.coordinator_user_id) targets.add(c.coordinator_user_id);
  }
  return [...targets];
}

async function assertDoctorOrCoordAccess(req, appointmentRaw) {
  if (!appointmentRaw) return false;
  const doctorId = appointmentRaw.doctor_user_id || appointmentRaw.doctorUserId;
  if (req.user.role === 'doctor' && req.user.id === doctorId) return true;
  if (req.user.role === 'coordinator') {
    return db.doctorAllowsCoordinator(doctorId, req.user.id);
  }
  return false;
}

router.get('/', authRequired, async (req, res) => {
  try {
    let filter = { viewerRole: req.user.role };
    if (req.user.role === 'patient') filter.patientUserId = req.user.id;
    if (req.user.role === 'doctor') filter.doctorUserId = req.user.id;
    if (req.user.role === 'coordinator' && req.query.doctorId) {
      const ok = await db.doctorAllowsCoordinator(req.query.doctorId, req.user.id);
      if (!ok) return res.status(403).json({ error: 'Not linked to this doctor' });
      filter.doctorUserId = req.query.doctorId;
    }
    const appointments = await db.listAppointments(filter);
    // Coordinator without doctorId: union of linked doctors
    if (req.user.role === 'coordinator' && !req.query.doctorId) {
      const doctors = await db.listCoordinatorDoctors(req.user.id);
      const ids = new Set(doctors.map((d) => d.id));
      const all = await db.listAppointments({ viewerRole: 'coordinator' });
      return res.json({ appointments: all.filter((a) => ids.has(a.doctorUserId)) });
    }
    res.json({ appointments });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to list appointments' });
  }
});

/** Public temporary join gate — never exposes a permanent doctor Meet URL in lists. */
router.get('/join/:token', async (req, res) => {
  try {
    const payload = await db.resolveJoinByToken(req.params.token);
    res.json(payload);
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Join failed' });
  }
});

router.get('/:id', authRequired, async (req, res) => {
  try {
    const raw = await db.getAppointmentRaw(req.params.id);
    if (!raw) return res.status(404).json({ error: 'Not found' });
    if (req.user.role === 'patient' && (raw.patient_user_id || raw.patientUserId) !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (req.user.role !== 'patient') {
      const ok = await assertDoctorOrCoordAccess(req, raw);
      if (!ok && req.user.role !== 'doctor') return res.status(403).json({ error: 'Forbidden' });
      if (req.user.role === 'doctor' && (raw.doctor_user_id || raw.doctorUserId) !== req.user.id) {
        return res.status(403).json({ error: 'Forbidden' });
      }
    }
    res.json({ appointment: await db.getAppointment(req.params.id, req.user.role) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load appointment' });
  }
});

/** Patient books → pending_payment + UPI intent payload */
router.post('/book', authRequired, requireRoles('patient'), bookLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    if (!body.doctorUserId || !body.date || !body.time) {
      return res.status(400).json({ error: 'doctorUserId, date, and time are required' });
    }
    const tele = !!(body.telemedicineConsent || body.consentAccepted);
    const honesty = !!(body.paymentHonestyConsent || body.paymentHonestyAccepted);
    if (!tele || !honesty) {
      return res.status(400).json({
        error: 'Telemedicine/DPDP consent and Payment Honesty Declaration are required (unchecked by default)',
      });
    }
    const meta = clientMeta(req);
    const result = await db.createBooking(body, req.user, {
      ...meta,
      policyVersion: body.policyVersion || POLICY_VERSION,
      telemedicineConsent: tele,
      paymentHonestyConsent: honesty,
    });
    push.notifyDoctorNewBooking(body.doctorUserId, result.appointment).catch(() => undefined);
    res.status(201).json(result);
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Booking failed' });
  }
});

/** Patient submits UTR (+ optional screenshot / refund UPI) */
router.post('/:id/payment', authRequired, requireRoles('patient'), payLimiter, async (req, res) => {
  try {
    const a = await db.submitPayment(req.params.id, req.body || {}, req.user);
    if (!a) return res.status(404).json({ error: 'Not found' });
    if (a.doctorUserId) push.notifyDoctorUtr(a.doctorUserId, a).catch(() => undefined);
    res.json({ appointment: a, message: 'Submitted for verification' });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Payment submit failed' });
  }
});

/** Re-fetch UPI intent for unpaid / rejected_unpaid appointments */
router.get('/:id/upi', authRequired, requireRoles('patient'), async (req, res) => {
  try {
    const raw = await db.getAppointmentRaw(req.params.id);
    if (!raw) return res.status(404).json({ error: 'Not found' });
    if ((raw.patient_user_id || raw.patientUserId) !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const doctor = await db.findUserById(raw.doctor_user_id || raw.doctorUserId);
    const ref = raw.booking_ref || raw.bookingRef;
    const amount = raw.fee_amount || raw.feeAmount || 0;
    const upiIntent = db.buildUpiIntent({
      upiId: doctor?.upi_id,
      payeeName: doctor?.name,
      amount,
      bookingRef: ref,
    });
    res.json({
      upiId: doctor?.upi_id || '',
      upiQrUrl: doctor?.upi_qr_url || '',
      upiIntent,
      amount,
      bookingRef: ref,
      payeeName: doctor?.name || '',
      doctorRegistration: doctor?.registration_number || '',
      doctorCouncil: doctor?.registration_council || '',
      paymentStatus: raw.payment_status || raw.paymentStatus,
      status: raw.status,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to build UPI payload' });
  }
});

/**
 * Doctor 3-way payment decision:
 * body.decision = accept | reject_refund | reject_unpaid
 */
router.post('/:id/payment-decision', authRequired, requireRoles('doctor'), requireApprovedDoctor, async (req, res) => {
  try {
    const raw = await db.getAppointmentRaw(req.params.id);
    if (!raw) return res.status(404).json({ error: 'Not found' });
    if ((raw.doctor_user_id || raw.doctorUserId) !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const a = await db.decidePayment(req.params.id, req.body.decision, req.body || {}, req.user);
    if (a?.patientUserId) push.notifyPatientDecision(a.patientUserId, a).catch(() => undefined);
    res.json({ appointment: a });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Decision failed' });
  }
});

router.post('/:id/check-in', authRequired, requireRoles('patient'), async (req, res) => {
  try {
    const a = await db.checkIn(req.params.id, req.user);
    if (!a) return res.status(404).json({ error: 'Not found' });
    if (a.doctorUserId) {
      const targets = await checkInNotifyTargets(a.doctorUserId);
      push.notifyCheckIn(targets, a).catch(() => undefined);
    }
    res.json({ appointment: a, message: 'Checked in — coordinator notified' });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({
      error: err.message || 'Check-in failed',
      code: err.code,
      opensAt: err.opensAt,
    });
  }
});

router.post('/:id/delay', authRequired, requireRoles('doctor', 'coordinator'), async (req, res) => {
  try {
    const raw = await db.getAppointmentRaw(req.params.id);
    if (!raw) return res.status(404).json({ error: 'Not found' });
    const ok = await assertDoctorOrCoordAccess(req, raw);
    if (!ok) return res.status(403).json({ error: 'Forbidden' });
    const minutes = Number(req.body.minutes || 0);
    const a = await db.setDelay(req.params.id, { minutes, note: req.body.note || '' }, req.user);
    if (a?.patientUserId) push.notifyPatientMeetOrDelay(a.patientUserId, a, 'delay').catch(() => undefined);
    res.json({ appointment: a });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to set delay' });
  }
});

/** Share Meet link (~5 min before) — doctor or linked coordinator */
router.post('/:id/release-meet', authRequired, requireRoles('doctor', 'coordinator'), async (req, res) => {
  try {
    const raw = await db.getAppointmentRaw(req.params.id);
    if (!raw) return res.status(404).json({ error: 'Not found' });
    const ok = await assertDoctorOrCoordAccess(req, raw);
    if (!ok) return res.status(403).json({ error: 'Forbidden' });
    const a = await db.releaseMeet(req.params.id, req.user, req.body.meetLink || null);
    if (a?.patientUserId) push.notifyPatientMeetOrDelay(a.patientUserId, a, 'meet').catch(() => undefined);
    res.json({ appointment: a });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to release Meet link' });
  }
});

/** Generic patch for staff (status transitions, labs, etc.) */
router.patch('/:id', authRequired, requireRoles('doctor', 'coordinator'), async (req, res) => {
  try {
    const raw = await db.getAppointmentRaw(req.params.id);
    if (!raw) return res.status(404).json({ error: 'Not found' });
    const ok = await assertDoctorOrCoordAccess(req, raw);
    if (!ok) return res.status(403).json({ error: 'Forbidden' });
    // Meet reveal only via POST /:id/release-meet (enforces verified payment)
    const body = { ...(req.body || {}) };
    delete body.meetLink;
    delete body.meetReleasedAt;
    delete body.meet_link;
    delete body.meet_released_at;
    const a = await db.patchAppointment(req.params.id, body, req.user);
    res.json(a);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to patch appointment' });
  }
});

/** Patient reschedule request — allowed until 2h before slot */
router.post('/:id/reschedule-request', authRequired, requireRoles('patient'), async (req, res) => {
  try {
    const preferredDate = req.body.preferredDate || req.body.preferred_date || req.body.date;
    const preferredTime = req.body.preferredTime || req.body.preferred_time || req.body.time;
    const appointment = await db.requestReschedule(
      req.params.id,
      { preferredDate, preferredTime },
      req.user
    );
    res.json({ appointment, message: 'Reschedule request submitted' });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Reschedule request failed' });
  }
});

/** Doctor / coordinator approve or reject reschedule */
router.post('/:id/reschedule-decision', authRequired, requireRoles('doctor', 'coordinator'), async (req, res) => {
  try {
    const raw = await db.getAppointmentRaw(req.params.id);
    if (!raw) return res.status(404).json({ error: 'Not found' });
    const ok = await assertDoctorOrCoordAccess(req, raw);
    if (!ok) return res.status(403).json({ error: 'Forbidden' });
    const decision = String(req.body.decision || '').toLowerCase();
    if (!['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'decision must be approved or rejected' });
    }
    const appointment = await db.decideReschedule(req.params.id, decision, req.user);
    res.json({ appointment, message: `Reschedule ${decision}` });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Reschedule decision failed' });
  }
});

/** Staff create (walk-in) — approved doctor or coordinator */
router.post('/', authRequired, requireRoles('doctor', 'coordinator'), async (req, res) => {
  try {
    if (req.user.role === 'doctor') {
      const user = await db.findUserById(req.user.id);
      if (user?.verification_status !== 'approved') {
        return res.status(403).json({ error: 'Doctor account pending verification' });
      }
    }
    const body = req.body || {};
    if (!body.doctorUserId && req.user.role === 'doctor') body.doctorUserId = req.user.id;
    const a = await db.upsertAppointment({
      ...body,
      status: body.status || 'confirmed',
      paymentStatus: body.paymentStatus || 'verified',
      bookingRef: body.bookingRef || db.bookingRef(),
    }, req.user);
    res.status(201).json(a);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create appointment' });
  }
});

module.exports = router;
