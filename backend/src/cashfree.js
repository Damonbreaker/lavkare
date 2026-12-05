'use strict';

const nodeCrypto = require('crypto');
const {
  CASHFREE_APP_ID,
  CASHFREE_SECRET_KEY,
  CASHFREE_ENV,
  CASHFREE_API_VERSION,
  FRONTEND_ORIGIN,
} = require('./config');

const webcrypto = globalThis.crypto || nodeCrypto.webcrypto;

function cashfreeBaseUrl() {
  return CASHFREE_ENV === 'PRODUCTION'
    ? 'https://api.cashfree.com/pg'
    : 'https://sandbox.cashfree.com/pg';
}

function cashfreeConfigured() {
  return !!(CASHFREE_APP_ID && CASHFREE_SECRET_KEY);
}

function cashfreeHeaders() {
  return {
    'Content-Type': 'application/json',
    'x-client-id': CASHFREE_APP_ID,
    'x-client-secret': CASHFREE_SECRET_KEY,
    'x-api-version': CASHFREE_API_VERSION || '2023-08-01',
  };
}

async function hmacSha256Base64(secret, message) {
  const enc = new TextEncoder();
  const key = await webcrypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await webcrypto.subtle.sign('HMAC', key, enc.encode(message));
  return Buffer.from(sig).toString('base64');
}

async function verifyWebhookSignature(rawBody, timestamp, signature) {
  if (!CASHFREE_SECRET_KEY || !timestamp || !signature) return false;
  const expected = await hmacSha256Base64(CASHFREE_SECRET_KEY, String(timestamp) + String(rawBody));
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  if (a.length !== b.length) return false;
  return nodeCrypto.timingSafeEqual(a, b);
}

function isWebhookTestPing(payload, headers) {
  const type = String(payload?.type || payload?.event || '').toUpperCase();
  if (type === 'TEST' || type === 'WEBHOOK_TEST' || type.includes('TEST')) return true;
  if (!headers['x-webhook-signature'] && !headers['x-webhook-signature'.toLowerCase()]) {
    // Dashboard "Test Endpoint" often omits signature and/or order payload
    if (!payload?.data?.order && !payload?.data?.payment) return true;
  }
  return false;
}

async function createOrder({
  orderId,
  orderAmount,
  customerId,
  customerName,
  customerEmail,
  customerPhone,
  returnUrl,
  orderNote,
  orderTags,
}) {
  if (!cashfreeConfigured()) {
    const err = new Error('Cashfree is not configured (CASHFREE_APP_ID / CASHFREE_SECRET_KEY)');
    err.status = 503;
    throw err;
  }
  const body = {
    order_id: orderId,
    order_amount: Number(orderAmount),
    order_currency: 'INR',
    customer_details: {
      customer_id: String(customerId).slice(0, 50),
      customer_name: String(customerName || 'Patient').slice(0, 100),
      customer_email: String(customerEmail || 'patient@lavkare.in').slice(0, 100),
      customer_phone: String(customerPhone || '9999999999').replace(/\D/g, '').slice(-10) || '9999999999',
    },
    order_meta: {
      return_url: returnUrl
        || `${FRONTEND_ORIGIN}/payment-status?order_id={order_id}`,
    },
  };
  if (orderNote) {
    body.order_note = String(orderNote).slice(0, 250);
  }
  if (orderTags && typeof orderTags === 'object') {
    const tags = {};
    for (const [k, v] of Object.entries(orderTags).slice(0, 10)) {
      tags[String(k).slice(0, 50)] = String(v == null ? '' : v).slice(0, 255);
    }
    body.order_tags = tags;
  }
  const res = await fetch(`${cashfreeBaseUrl()}/orders`, {
    method: 'POST',
    headers: cashfreeHeaders(),
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || `Cashfree create order failed (${res.status})`);
    err.status = 502;
    err.data = data;
    throw err;
  }
  return data;
}

async function getOrder(orderId) {
  if (!cashfreeConfigured()) {
    const err = new Error('Cashfree is not configured');
    err.status = 503;
    throw err;
  }
  const res = await fetch(`${cashfreeBaseUrl()}/orders/${encodeURIComponent(orderId)}`, {
    method: 'GET',
    headers: cashfreeHeaders(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || `Cashfree get order failed (${res.status})`);
    err.status = 502;
    err.data = data;
    throw err;
  }
  return data;
}

module.exports = {
  cashfreeBaseUrl,
  cashfreeConfigured,
  createOrder,
  getOrder,
  verifyWebhookSignature,
  isWebhookTestPing,
  hmacSha256Base64,
};
