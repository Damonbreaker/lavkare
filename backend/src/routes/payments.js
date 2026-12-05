'use strict';

const express = require('express');
const db = require('../db');
const cashfree = require('../cashfree');
const { FRONTEND_ORIGIN, PLATFORM_FEE_PERCENT, CASHFREE_ENV } = require('../config');
const { authRequired, requireRoles } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');

const router = express.Router();
const createLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  keyFn: (req) => `cf-create:${req.user?.id || req.ip || 'anon'}`,
});

function sanitizeIdPart(value, maxLen) {
  return String(value || '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, maxLen || 12);
}

/** Visible doctor + appointment IDs in Cashfree Transactions (<= 50 chars). */
function makeOrderId(doctorId, appointmentId) {
  const doc = sanitizeIdPart(doctorId, 10);
  const apt = sanitizeIdPart(appointmentId, 12);
  const ts = String(Date.now());
  let id = `LK_DOC${doc}_APT${apt}_${ts}`;
  if (id.length > 50) {
    const budget = 50 - (`LK_DOC${doc}_APT${apt}_`).length;
    id = `LK_DOC${doc}_APT${apt}_${ts.slice(-Math.max(budget, 6))}`;
  }
  return id.slice(0, 50);
}

function buildOrderNote(doctor, appointmentId, patient) {
  const note = `Doctor: ${doctor?.name || 'Doctor'} (ID: ${doctor?.id || ''}) | Appt #${appointmentId} | Patient: ${patient?.name || 'Patient'}`;
  return note.slice(0, 250);
}

/** POST /api/payments/cashfree/create-order */
router.post('/cashfree/create-order', authRequired, requireRoles('patient'), createLimiter, async (req, res) => {
  try {
    const appointmentId = String(req.body.appointmentId || req.body.appointment_id || '').trim();
    if (!appointmentId) return res.status(400).json({ error: 'appointmentId is required' });

    const raw = await db.getAppointmentRaw(appointmentId);
    if (!raw) return res.status(404).json({ error: 'Appointment not found' });
    if ((raw.patient_user_id || raw.patientUserId) !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const paymentStatus = raw.payment_status || raw.paymentStatus;
    if (paymentStatus === 'verified' || paymentStatus === 'verified_refund_due') {
      return res.status(400).json({ error: 'Appointment is already paid' });
    }

    const amount = Number(raw.fee_amount != null ? raw.fee_amount : raw.feeAmount) || 0;
    if (amount <= 0) return res.status(400).json({ error: 'Invalid consultation fee on appointment' });

    const doctorId = raw.doctor_user_id || raw.doctorUserId;
    const doctor = doctorId ? await db.findUserById(doctorId) : null;
    if (!doctor) return res.status(400).json({ error: 'Doctor not found for appointment' });

    const patient = await db.findUserById(req.user.id);
    const orderId = makeOrderId(doctor.id, appointmentId);
    const orderNote = buildOrderNote(doctor, appointmentId, patient);
    const orderTags = {
      doctor_id: String(doctor.id),
      doctor_name: String(doctor.name || 'Doctor').slice(0, 60),
      appointment_id: String(appointmentId),
      patient_id: String(patient?.id || req.user.id),
    };
    const returnUrl = `${FRONTEND_ORIGIN}/payment-status?order_id={order_id}`;

    const cfOrder = await cashfree.createOrder({
      orderId,
      orderAmount: amount,
      customerId: req.user.id,
      customerName: patient?.name || req.user.name || 'Patient',
      customerEmail: patient?.email || req.user.email,
      customerPhone: patient?.phone || '9999999999',
      returnUrl,
      orderNote,
      orderTags,
    });

    await db.setCashfreeOrderId(appointmentId, orderId, orderNote);

    const paymentSessionId = cfOrder.payment_session_id || cfOrder.paymentSessionId;
    if (!paymentSessionId) {
      return res.status(502).json({ error: 'Cashfree did not return payment_session_id', data: cfOrder });
    }

    res.status(201).json({
      order_id: orderId,
      payment_session_id: paymentSessionId,
      order_amount: amount,
      order_currency: 'INR',
      order_note: orderNote,
      appointmentId,
      mode: CASHFREE_ENV === 'PRODUCTION' ? 'production' : 'sandbox',
    });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to create Cashfree order', data: err.data });
  }
});

/**
 * POST /api/payments/cashfree/webhook
 * Mounted with express.raw so signature uses the exact body bytes.
 */
async function cashfreeWebhookHandler(req, res) {
  try {
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body.toString('utf8')
      : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));

    let payload = {};
    try {
      payload = rawBody ? JSON.parse(rawBody) : {};
    } catch (_) {
      payload = {};
    }

    const headers = Object.fromEntries(
      Object.entries(req.headers || {}).map(([k, v]) => [String(k).toLowerCase(), v])
    );

    if (cashfree.isWebhookTestPing(payload, headers)) {
      return res.status(200).json({ ok: true, test: true });
    }

    const timestamp = headers['x-webhook-timestamp'] || '';
    const signature = headers['x-webhook-signature'] || '';
    const ok = await cashfree.verifyWebhookSignature(rawBody, timestamp, signature);
    if (!ok) {
      return res.status(401).json({ error: 'Invalid webhook signature' });
    }

    const type = String(payload.type || payload.event || '').toUpperCase();
    const order = payload.data?.order || {};
    const payment = payload.data?.payment || {};
    const orderId = order.order_id || payload.order_id || '';
    const orderStatus = String(order.order_status || payment.payment_status || '').toUpperCase();
    const cfPaymentId = payment.cf_payment_id || payment.payment_id || '';

    const isSuccess = type.includes('PAYMENT_SUCCESS')
      || type === 'PAYMENT_SUCCESS_WEBHOOK'
      || orderStatus === 'PAID'
      || orderStatus === 'SUCCESS';

    if (isSuccess && orderId) {
      await db.settleCashfreePayment({
        orderId,
        cfPaymentId,
        platformFeePercent: PLATFORM_FEE_PERCENT,
        actor: { id: 'cashfree-webhook', role: 'system' },
      });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[cashfree webhook]', err);
    // Acknowledge to avoid endless retries on app bugs; log for ops
    return res.status(200).json({ ok: false, error: err.message || 'webhook error' });
  }
}

/** GET /api/payments/cashfree/verify/:orderId */
router.get('/cashfree/verify/:orderId', authRequired, async (req, res) => {
  try {
    const orderId = String(req.params.orderId || '').trim();
    if (!orderId) return res.status(400).json({ error: 'orderId required' });

    const raw = await db.findAppointmentByCashfreeOrderId(orderId);
    if (!raw) return res.status(404).json({ error: 'No appointment for this order' });

    const patientId = raw.patient_user_id || raw.patientUserId;
    const doctorId = raw.doctor_user_id || raw.doctorUserId;
    if (req.user.role === 'patient' && patientId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (req.user.role === 'doctor' && doctorId !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const cfOrder = await cashfree.getOrder(orderId);
    const status = String(cfOrder.order_status || '').toUpperCase();
    let appointment = await db.getAppointment(raw.id, req.user.role);

    if (status === 'PAID') {
      appointment = await db.settleCashfreePayment({
        appointmentId: raw.id,
        orderId,
        cfPaymentId: cfOrder.cf_order_id || cfOrder.order_id || '',
        platformFeePercent: PLATFORM_FEE_PERCENT,
        actor: req.user,
      });
      // Re-map for viewer role
      appointment = await db.getAppointment(raw.id, req.user.role);
    }

    res.json({
      order_id: orderId,
      order_status: status,
      appointment,
      paid: status === 'PAID' || appointment?.paymentStatus === 'verified',
    });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Verify failed' });
  }
});

module.exports = { router, cashfreeWebhookHandler };
