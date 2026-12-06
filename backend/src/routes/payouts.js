'use strict';

const express = require('express');
const db = require('../db');
const { authRequired, requireRoles } = require('../middleware/auth');

const router = express.Router();

/** GET /api/coordinator/payouts */
router.get('/payouts', authRequired, requireRoles('coordinator'), async (req, res) => {
  try {
    const groups = await db.listPayoutsGrouped();
    const totals = groups.reduce(
      (acc, g) => {
        acc.unpaidToDoctors += g.netPayable;
        acc.platformCommission += g.platformFeeEarned || g.platformFeeTotal || 0;
        acc.settled += g.settledNet;
        return acc;
      },
      { unpaidToDoctors: 0, platformCommission: 0, settled: 0 }
    );
    res.json({ doctors: groups, totals });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to list payouts' });
  }
});

/** POST /api/coordinator/payouts/settle */
router.post('/payouts/settle', authRequired, requireRoles('coordinator'), async (req, res) => {
  try {
    const payoutIds = req.body.payout_ids || req.body.payoutIds || [];
    const payoutUtr = req.body.payout_utr || req.body.payoutUtr || '';
    const doctors = await db.settleDoctorPayouts(payoutIds, payoutUtr, req.user);
    const totals = doctors.reduce(
      (acc, g) => {
        acc.unpaidToDoctors += g.netPayable;
        acc.platformCommission += g.platformFeeEarned || g.platformFeeTotal || 0;
        acc.settled += g.settledNet;
        return acc;
      },
      { unpaidToDoctors: 0, platformCommission: 0, settled: 0 }
    );
    res.json({ doctors, totals, message: 'Payouts marked settled' });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Settle failed' });
  }
});

/** GET /api/doctors/me/earnings — doctor read-only */
router.get('/me/earnings', authRequired, requireRoles('doctor'), async (req, res) => {
  try {
    const earnings = await db.listDoctorEarnings(req.user.id);
    res.json(earnings);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load earnings' });
  }
});

module.exports = router;
