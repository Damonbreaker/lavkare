'use strict';

const express = require('express');
const db = require('../db');
const push = require('../push');
const { authRequired, clientMeta } = require('../middleware/auth');

const router = express.Router();

router.get('/vapid-public-key', (_req, res) => {
  const key = push.getVapidPublicKey();
  if (!key) return res.status(503).json({ error: 'Web Push not configured', enabled: false });
  res.json({ publicKey: key, enabled: true });
});

router.post('/subscribe', authRequired, async (req, res) => {
  try {
    if (!push.isPushEnabled()) return res.status(503).json({ error: 'Web Push not configured' });
    const meta = clientMeta(req);
    await db.savePushSubscription(req.user.id, req.body?.subscription || req.body, meta.userAgent);
    await db.audit(req.user, 'push.subscribe', {});
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Subscribe failed' });
  }
});

router.delete('/subscribe', authRequired, async (req, res) => {
  try {
    await db.deletePushSubscription(req.user.id, req.body?.endpoint || null);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Unsubscribe failed' });
  }
});

module.exports = router;
