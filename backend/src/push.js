'use strict';

/**
 * Web Push helper. Uses `web-push` when installed; otherwise stays disabled
 * (WhatsApp deep-links remain available on the frontend).
 */
const {
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY,
  VAPID_SUBJECT,
  NODE_ENV,
} = require('./config');
const db = require('./db');

let webpush = null;
try {
  webpush = require('web-push');
} catch (_) {
  webpush = null;
}

let publicKey = VAPID_PUBLIC_KEY;
let privateKey = VAPID_PRIVATE_KEY;
let configured = false;

function initPush() {
  if (!webpush) {
    console.warn('[lavkare-api] web-push package missing — Web Push disabled (WhatsApp fallback OK)');
    configured = false;
    return;
  }
  if (publicKey && privateKey) {
    webpush.setVapidDetails(VAPID_SUBJECT, publicKey, privateKey);
    configured = true;
    console.log('[lavkare-api] Web Push VAPID configured from env');
    return;
  }
  if (NODE_ENV === 'production') {
    console.warn('[lavkare-api] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY missing — Web Push disabled');
    configured = false;
    return;
  }
  const keys = webpush.generateVAPIDKeys();
  publicKey = keys.publicKey;
  privateKey = keys.privateKey;
  webpush.setVapidDetails(VAPID_SUBJECT, publicKey, privateKey);
  configured = true;
  console.warn('[lavkare-api] Dev VAPID keys generated (set VAPID_* env for stable subscriptions)');
}

function getVapidPublicKey() {
  return configured ? publicKey : '';
}

function isPushEnabled() {
  return configured;
}

async function notifyUser(userId, payload) {
  if (!configured || !userId || !webpush) return { sent: 0 };
  const subs = await db.listPushSubscriptions(userId);
  let sent = 0;
  const body = JSON.stringify({
    title: payload.title || 'LavKare',
    body: payload.body || '',
    url: payload.url || '/',
    tag: payload.tag || 'lavkare',
  });
  for (const s of subs) {
    const subscription = {
      endpoint: s.endpoint,
      keys: { p256dh: s.p256dh, auth: s.auth },
    };
    try {
      await webpush.sendNotification(subscription, body);
      sent += 1;
    } catch (err) {
      const code = err.statusCode || err.status;
      if (code === 404 || code === 410) {
        await db.deletePushSubscription(userId, s.endpoint).catch(() => undefined);
      } else {
        console.warn('[push] send failed', code || err.message);
      }
    }
  }
  return { sent };
}

async function notifyDoctorNewBooking(doctorUserId, appointment) {
  return notifyUser(doctorUserId, {
    title: 'New LavKare booking',
    body: `${appointment.patientName} · ${appointment.date} ${appointment.time} · ${appointment.bookingRef || ''}`,
    url: '/doctor/',
    tag: 'booking-' + appointment.id,
  });
}

async function notifyDoctorUtr(doctorUserId, appointment) {
  return notifyUser(doctorUserId, {
    title: 'UTR submitted — verify payment',
    body: `${appointment.patientName} · UTR ${appointment.utrNumber || ''} · ₹${appointment.feeAmount || 0}`,
    url: '/doctor/',
    tag: 'utr-' + appointment.id,
  });
}

async function notifyPatientDecision(patientUserId, appointment) {
  const ok = appointment.paymentStatus === 'verified' && appointment.status === 'confirmed';
  const refund = appointment.status === 'rejected_refund_due';
  return notifyUser(patientUserId, {
    title: ok ? 'Appointment confirmed' : refund ? 'Appointment rejected — refund due' : 'Appointment update',
    body: ok
      ? `Confirmed for ${appointment.date} ${appointment.time} (${appointment.bookingRef || ''})`
      : `Status: ${appointment.status}. ${appointment.rejectionReason || ''}`.trim(),
    url: '/patient/',
    tag: 'decision-' + appointment.id,
  });
}

async function notifyCheckIn(targets, appointment) {
  const results = [];
  for (const uid of targets) {
    results.push(await notifyUser(uid, {
      title: 'Patient checked in',
      body: `${appointment.patientName} is in the waiting room · ${appointment.time}`,
      url: '/coordinator/',
      tag: 'checkin-' + appointment.id,
    }));
  }
  return results;
}

async function notifyPatientMeetOrDelay(patientUserId, appointment, kind) {
  if (kind === 'meet') {
    return notifyUser(patientUserId, {
      title: 'Meet link ready',
      body: `Your Google Meet link for ${appointment.time} is available in LavKare.`,
      url: '/patient/',
      tag: 'meet-' + appointment.id,
    });
  }
  return notifyUser(patientUserId, {
    title: 'Clinic delay update',
    body: `Delay +${appointment.delayMinutes || 0} min${appointment.delayNote ? ' — ' + appointment.delayNote : ''}`,
    url: '/patient/',
    tag: 'delay-' + appointment.id,
  });
}

module.exports = {
  initPush,
  getVapidPublicKey,
  isPushEnabled,
  notifyUser,
  notifyDoctorNewBooking,
  notifyDoctorUtr,
  notifyPatientDecision,
  notifyCheckIn,
  notifyPatientMeetOrDelay,
};
