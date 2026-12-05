'use strict';

const express = require('express');
const db = require('../db');
const { authRequired, requireRoles } = require('../middleware/auth');
const { runDoctorVerification } = require('../doctorVerify');

const router = express.Router();

/** Public-ish list of verified doctors for patient booking (auth required). */
router.get('/', authRequired, async (req, res) => {
  try {
    const verifiedOnly = !(req.query.all === '1' && req.user.role !== 'patient');
    const doctors = await db.listDoctors({ verifiedOnly });
    res.json({ doctors });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to list doctors' });
  }
});

/** Coordinator: pending NMC/registration approvals */
router.get('/pending', authRequired, requireRoles('coordinator'), async (req, res) => {
  try {
    res.json({ doctors: await db.listPendingDoctors() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to list pending doctors' });
  }
});

/** Doctor assigns coordinator by @username */
router.post('/me/coordinators', authRequired, requireRoles('doctor'), async (req, res) => {
  try {
    const username = String(req.body.username || '').trim();
    if (!username) return res.status(400).json({ error: 'Coordinator username required' });
    // Switching to assigned coordinator
    await db.updateUser(req.user.id, { isSelfCoordinator: false }, req.user);
    const link = await db.linkCoordinator(req.user.id, username, req.user);
    res.status(201).json({ link, user: await db.publicUser(await db.findUserById(req.user.id)) });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to link coordinator' });
  }
});

router.get('/me/coordinators', authRequired, requireRoles('doctor'), async (req, res) => {
  try {
    res.json({ coordinators: await db.listDoctorCoordinators(req.user.id) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to list coordinators' });
  }
});

router.post('/me/self-coordinator', authRequired, requireRoles('doctor'), async (req, res) => {
  try {
    const enabled = req.body.enabled !== false;
    const user = await db.updateUser(req.user.id, { isSelfCoordinator: enabled }, req.user);
    res.json({ user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update self-coordinator flag' });
  }
});

/** Coordinator: doctors linked to me */
router.get('/linked/mine', authRequired, requireRoles('coordinator'), async (req, res) => {
  try {
    res.json({ doctors: await db.listCoordinatorDoctors(req.user.id) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to list linked doctors' });
  }
});

/** Tier 1+2: re-run automated registry / QR / OCR checks */
router.post('/verify-registration', authRequired, requireRoles('coordinator', 'doctor'), async (req, res) => {
  try {
    let doctorId = String(req.body.doctorId || req.body.id || '').trim();
    if (req.user.role === 'doctor') doctorId = req.user.id;
    if (!doctorId) return res.status(400).json({ error: 'doctorId required' });
    const user = await db.findUserById(doctorId);
    if (!user || user.role !== 'doctor') return res.status(404).json({ error: 'Doctor not found' });
    if (req.user.role === 'coordinator') {
      // Coordinators may verify any pending/linked doctor; keep open for approval queue
    }
    const verificationMeta = await runDoctorVerification(user);
    const updated = await db.updateUser(doctorId, { verificationMeta }, req.user);
    res.json({
      doctor: updated,
      verificationMeta,
      badges: verificationMeta.badges || [],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Verification check failed' });
  }
});

/** Admin-style verify (coordinator can approve pending doctors) */
router.patch('/:id/verify', authRequired, requireRoles('coordinator'), async (req, res) => {
  try {
    const status = String(req.body.status || 'approved');
    if (!['pending', 'approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }
    const user = await db.findUserById(req.params.id);
    if (!user || user.role !== 'doctor') return res.status(404).json({ error: 'Doctor not found' });
    const updated = await db.updateUser(req.params.id, {
      verificationStatus: status,
      verifiedAt: status === 'approved' ? new Date().toISOString() : null,
      verifiedBy: req.user.id,
    }, req.user);
    res.json({ doctor: updated });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to verify doctor' });
  }
});

router.get('/:id', authRequired, async (req, res) => {
  try {
    const user = await db.findUserById(req.params.id);
    if (!user || user.role !== 'doctor') return res.status(404).json({ error: 'Doctor not found' });
    if (req.user.role === 'patient' && user.verification_status !== 'approved') {
      return res.status(404).json({ error: 'Doctor not found' });
    }
    res.json({ doctor: db.publicDoctorCard(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load doctor' });
  }
});

module.exports = router;
