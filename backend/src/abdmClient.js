'use strict';

const crypto = require('crypto');
const {
  ABDM_ENV,
  ABDM_GATEWAY_URL,
  ABDM_ABHA_URL,
  ABDM_CM_ID,
  ABDM_CLIENT_ID,
  ABDM_CLIENT_SECRET,
  ABDM_CALLBACK_URL,
  ABDM_CONFIGURED,
} = require('./config');

let cachedToken = null;
let cachedExpiresAt = 0;

function isAbdmConfigured() {
  return ABDM_CONFIGURED;
}

function newRequestId() {
  return crypto.randomUUID();
}

function isoTimestamp() {
  return new Date().toISOString();
}

function gatewayHeaders(extra = {}) {
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'REQUEST-ID': newRequestId(),
    TIMESTAMP: isoTimestamp(),
    'X-CM-ID': ABDM_CM_ID,
    ...extra,
  };
}

function sessionCandidateUrls() {
  const base = ABDM_GATEWAY_URL.replace(/\/$/, '');
  const urls = [];
  // If ABDM_GATEWAY_URL already ends with /gateway, append /v3|/v0.5 only
  if (/\/gateway$/i.test(base)) {
    urls.push(`${base}/v3/sessions`, `${base}/v0.5/sessions`);
  } else if (/\/api\/hiecm$/i.test(base)) {
    urls.push(`${base}/gateway/v3/sessions`, `${base}/gateway/v0.5/sessions`);
  } else {
    urls.push(
      `${base}/gateway/v3/sessions`,
      `${base}/gateway/v0.5/sessions`,
      `${base}/v3/sessions`,
      `${base}/v0.5/sessions`
    );
  }
  // Known ABDM Sandbox hosts (V3 preferred, v0.5 fallback for current client credentials)
  urls.push(
    'https://dev.abdm.gov.in/api/hiecm/gateway/v3/sessions',
    'https://dev.abdm.gov.in/gateway/v3/sessions',
    'https://dev.abdm.gov.in/gateway/v0.5/sessions'
  );
  return [...new Set(urls)];
}

/**
 * Cached Gateway session (V3 preferred, Sandbox v0.5 fallback).
 * Auto-refreshes ~60s before expiry.
 */
async function getGatewayToken({ force = false } = {}) {
  if (!isAbdmConfigured()) {
    const err = new Error('ABDM_CLIENT_ID / ABDM_CLIENT_SECRET not configured');
    err.status = 503;
    throw err;
  }
  const now = Date.now();
  if (!force && cachedToken && cachedExpiresAt > now + 60_000) {
    return { accessToken: cachedToken, cached: true, expiresAt: cachedExpiresAt };
  }

  const payload = JSON.stringify({
    clientId: ABDM_CLIENT_ID,
    clientSecret: ABDM_CLIENT_SECRET,
    grantType: 'client_credentials',
  });

  let lastErr = null;
  for (const url of sessionCandidateUrls()) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: gatewayHeaders(),
        body: payload,
      });
      const raw = await res.text();
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (_) { body = { raw: String(raw).slice(0, 200) }; }
      if (!res.ok) {
        console.warn('[abdm] session candidate failed', res.status, url);
        lastErr = {
          status: res.status,
          url,
          body,
          message: body?.error?.message || body?.message || body?.description || `ABDM session HTTP ${res.status}`,
        };
        continue;
      }
      const accessToken = body.accessToken || body.access_token || body.token || '';
      if (!accessToken) {
        lastErr = { status: res.status, url, body, message: 'ABDM session missing accessToken' };
        continue;
      }
      const expiresIn = Number(body.expiresIn || body.expires_in || 1200);
      cachedToken = accessToken;
      cachedExpiresAt = Date.now() + Math.max(60, expiresIn) * 1000;
      console.log('[abdm] gateway session ok via', url, 'expiresIn=', expiresIn);
      return {
        accessToken,
        cached: false,
        expiresAt: cachedExpiresAt,
        expiresIn,
        tokenType: body.tokenType || body.token_type || 'Bearer',
        sessionUrl: url,
      };
    } catch (err) {
      lastErr = { status: 0, url, message: err.message || String(err) };
      console.warn('[abdm] session network error', url, err.message || err);
    }
  }

  console.error('[abdm] gateway session failed all candidates', lastErr);
  const err = new Error(lastErr?.message || 'ABDM gateway session failed');
  err.status = 502;
  err.metaStatus = lastErr?.status;
  err.metaBody = lastErr?.body;
  throw err;
}

async function listBridgeServices() {
  const { accessToken } = await getGatewayToken();
  const base = ABDM_GATEWAY_URL.replace(/\/$/, '');
  const urls = [...new Set([
    `${base}/gateway/v3/bridge-services`,
    `${base}/v3/bridge-services`,
    'https://dev.abdm.gov.in/api/hiecm/gateway/v3/bridge-services',
    'https://dev.abdm.gov.in/gateway/v3/bridge-services',
  ])];
  let last = null;
  for (const url of urls) {
    const res = await fetch(url, {
      method: 'GET',
      headers: gatewayHeaders({ Authorization: `Bearer ${accessToken}` }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return body;
    last = { status: res.status, url, body };
    console.warn('[abdm] bridge-services candidate failed', res.status, url);
  }
  console.error('[abdm] bridge-services failed', last);
  const err = new Error(last?.body?.message || `ABDM bridge-services HTTP ${last?.status || 502}`);
  err.status = 502;
  err.metaStatus = last?.status;
  err.metaBody = last?.body;
  throw err;
}

function normalizeHprId(raw) {
  const s = String(raw || '').trim();
  // Allow HPR address like 12-3456-7890-1234 or digits-only 14
  const digits = s.replace(/\D/g, '');
  if (digits.length === 14) return { kind: 'id', value: digits, display: digits };
  if (/^[a-z0-9._-]+@[a-z0-9.-]+$/i.test(s)) return { kind: 'address', value: s.toLowerCase(), display: s.toLowerCase() };
  return null;
}

function normalizeAbha(raw) {
  const s = String(raw || '').trim();
  const digits = s.replace(/\D/g, '');
  if (digits.length === 14) {
    return {
      kind: 'number',
      abha_number: digits.replace(/(\d{2})(\d{4})(\d{4})(\d{4})/, '$1-$2-$3-$4'),
      abha_address: '',
      display: digits,
    };
  }
  if (/^[a-z0-9._-]+@[a-z0-9.-]+$/i.test(s)) {
    return { kind: 'address', abha_number: '', abha_address: s.toLowerCase(), display: s.toLowerCase() };
  }
  return null;
}

function publicAbdmStatus() {
  return {
    configured: isAbdmConfigured(),
    env: ABDM_ENV,
    gatewayUrl: ABDM_GATEWAY_URL,
    abhaUrl: ABDM_ABHA_URL,
    cmId: ABDM_CM_ID,
    callbackUrl: ABDM_CALLBACK_URL,
    sandbox: ABDM_ENV === 'sandbox',
  };
}

module.exports = {
  isAbdmConfigured,
  getGatewayToken,
  listBridgeServices,
  normalizeHprId,
  normalizeAbha,
  publicAbdmStatus,
  gatewayHeaders,
  newRequestId,
};
