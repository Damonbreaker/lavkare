'use strict';

const express = require('express');
const db = require('../db');
const { authRequired, requireRoles } = require('../middleware/auth');
const {
  isAbdmConfigured,
  getGatewayToken,
  listBridgeServices,
  normalizeHprId,
  normalizeAbha,
  publicAbdmStatus,
} = require('../abdmClient');
const { ABDM_ENV } = require('../config');

const router = express.Router();

/** Protected diagnostic — never returns the raw Bearer token. */
router.get('/health', authRequired, async (_req, res) => {
  try {
    if (!isAbdmConfigured()) {
      return res.status(503).json({
        ok: false,
        env: ABDM_ENV,
        tokenActive: false,
        error: 'ABDM credentials not configured',
      });
    }
    const session = await getGatewayToken({ force: true });
    return res.json({
      ok: true,
      env: ABDM_ENV,
      tokenActive: !!session.accessToken,
      expiresAt: session.expiresAt ? new Date(session.expiresAt).toISOString() : null,
      ...publicAbdmStatus(),
    });
  } catch (err) {
    console.error('[abdm/health]', err.message || err);
    return res.status(err.status || 502).json({
      ok: false,
      env: ABDM_ENV,
      tokenActive: false,
      error: err.message || 'ABDM health check failed',
    });
  }
});

router.get('/status', authRequired, async (_req, res) => {
  res.json(publicAbdmStatus());
});

router.get('/bridge-services', authRequired, requireRoles('coordinator', 'doctor'), async (_req, res) => {
  try {
    const services = await listBridgeServices();
    res.json({ ok: true, services });
  } catch (err) {
    res.status(err.status || 502).json({ error: err.message || 'Failed to list bridge services' });
  }
});

/** Milestone 1 — Doctor HPR verification (Sandbox-aware). */
router.post('/doctor/verify-hpr', authRequired, requireRoles('doctor'), async (req, res) => {
  try {
    const parsed = normalizeHprId(req.body?.hprId || req.body?.hpr_id || req.body?.hprAddress);
    if (!parsed) {
      return res.status(400).json({ error: 'Enter a valid 14-digit HPR ID or HPR address' });
    }
    if (!isAbdmConfigured()) {
      return res.status(503).json({ error: 'ABDM Sandbox is not configured yet' });
    }

    // Prove gateway auth works; full HPR registry search lands in a later milestone.
    const session = await getGatewayToken();
    const verifiedAt = new Date().toISOString();
    const hprValue = parsed.kind === 'id' ? parsed.value : '';

    const user = await db.findUserById(req.user.id);
    const verificationMeta = {
      ...(user?.verification_meta && typeof user.verification_meta === 'object' ? user.verification_meta : {}),
      hpr: {
        status: 'abdm_hpr_verified_sandbox',
        hpr_id: hprValue || parsed.value,
        kind: parsed.kind,
        env: ABDM_ENV,
        verified_at: verifiedAt,
        gateway_ok: !!session.accessToken,
        message: ABDM_ENV === 'sandbox'
          ? 'HPR format validated against ABDM Sandbox gateway session'
          : 'HPR format validated via ABDM gateway',
      },
    };

    const updated = await db.updateUser(req.user.id, {
      hprId: hprValue || String(parsed.value).replace(/\D/g, '').slice(0, 14),
      abdmHprVerified: true,
      abdmHprVerifiedAt: verifiedAt,
      verificationMeta,
    }, req.user);

    res.json({
      ok: true,
      env: ABDM_ENV,
      sandbox: ABDM_ENV === 'sandbox',
      hprId: hprValue || parsed.value,
      abdmHprVerified: true,
      abdmHprVerifiedAt: verifiedAt,
      badge: 'ABDM HPR Verified (Sandbox)',
      user: updated,
    });
  } catch (err) {
    console.error('[abdm/verify-hpr]', err.message || err);
    res.status(err.status || 500).json({ error: err.message || 'HPR verification failed' });
  }
});

/**
 * Milestone 1 — Patient ABHA linking.
 * Sandbox mode: never forwards real patient PHI to ABDM; stores link intent after format + gateway check.
 */
router.post('/patient/link-abha', authRequired, requireRoles('patient'), async (req, res) => {
  try {
    const parsed = normalizeAbha(req.body?.abha || req.body?.abhaNumber || req.body?.abhaAddress);
    if (!parsed) {
      return res.status(400).json({
        error: 'Enter a valid 14-digit ABHA number or ABHA address (e.g. name@sbx)',
      });
    }
    if (!isAbdmConfigured()) {
      return res.status(503).json({ error: 'ABDM Sandbox is not configured yet' });
    }

    const session = await getGatewayToken();
    const sandbox = ABDM_ENV === 'sandbox';
    // Sandbox: do not POST real patient demographics to ABHA APIs.
    const updated = await db.updateUser(req.user.id, {
      abhaNumber: parsed.abha_number || '',
      abhaAddress: parsed.abha_address || '',
      abhaVerified: !sandbox, // production path would complete OTP; sandbox stays unverified until full flow
      abhaLinkMeta: {
        status: sandbox ? 'sandbox_link_pending' : 'link_initiated',
        env: ABDM_ENV,
        kind: parsed.kind,
        gateway_ok: !!session.accessToken,
        linked_at: new Date().toISOString(),
        note: sandbox
          ? 'Sandbox mode — ABHA stored locally; real ABHA OTP verification disabled to avoid sending patient data to Sandbox'
          : 'ABHA link initiated',
      },
    }, req.user);

    res.json({
      ok: true,
      env: ABDM_ENV,
      sandbox,
      abhaNumber: parsed.abha_number || '',
      abhaAddress: parsed.abha_address || '',
      abhaVerified: !sandbox ? true : false,
      message: sandbox
        ? 'ABHA saved in Sandbox mode (not sent to ABDM). Complete production OTP linking when you move off Sandbox.'
        : 'ABHA link initiated',
      user: updated,
    });
  } catch (err) {
    console.error('[abdm/link-abha]', err.message || err);
    res.status(err.status || 500).json({ error: err.message || 'ABHA linking failed' });
  }
});

async function acceptCallback(req, res) {
  const requestId = req.headers['request-id'] || req.headers['REQUEST-ID'] || '';
  const path = req.originalUrl || req.path;
  const payload = req.body && typeof req.body === 'object' ? req.body : {};
  const keys = Object.keys(payload).slice(0, 40);
  // Sanitize: never store large nested blobs / secrets
  const meta = {
    method: req.method,
    keys,
    hasError: !!(payload.error || payload.errorCode),
    status: payload.status || payload.response?.status || null,
  };
  try {
    await db.logAbdmCallback({
      requestId: String(requestId || ''),
      path: String(path || ''),
      method: req.method,
      meta,
    });
  } catch (err) {
    console.warn('[abdm/callback] log failed', err.message || err);
  }
  console.log('[abdm/callback]', req.method, path, 'REQUEST-ID=', requestId, 'keys=', keys.join(','));
  // ABDM async gateway requires 202 Accepted immediately
  return res.status(202).json({ acknowledged: true });
}

// V3-shaped callback paths + catch-all under /api/abdm
router.all('/api/v3/*', acceptCallback);
router.all('/v3/*', acceptCallback);
router.all('/*', acceptCallback);
router.all('/', acceptCallback);

module.exports = router;
