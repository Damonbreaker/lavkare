'use strict';

const express = require('express');
const QRCode = require('qrcode');
const db = require('../db');
const { authRequired, requireRoles } = require('../middleware/auth');
const { runDoctorVerification } = require('../doctorVerify');
const { SUPPORT_WHATSAPP, SUPPORT_EMAIL, FRONTEND_ORIGIN } = require('../config');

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

/** Coordinator: approved doctors + Welcome Kit tracking */
router.get('/approved', authRequired, requireRoles('coordinator'), async (req, res) => {
  try {
    res.json({
      doctors: await db.listApprovedDoctorsForCoordinator(),
      supportWhatsApp: SUPPORT_WHATSAPP,
      supportEmail: SUPPORT_EMAIL,
      frontendOrigin: String(FRONTEND_ORIGIN || 'https://lavkare.in').replace(/\/$/, ''),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to list approved doctors' });
  }
});

/**
 * Public doctor profile by @username — only approved doctors.
 * Used by lavkare.in/d/<username> booking landing.
 */
router.get('/public/by-username/:username', async (req, res) => {
  try {
    const user = await db.findUserByUsername(req.params.username);
    if (!user || user.role !== 'doctor' || user.verification_status !== 'approved') {
      return res.status(404).json({ error: 'Doctor not found' });
    }
    res.json({ doctor: db.publicDoctorCard(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load doctor profile' });
  }
});

/** Public Welcome Kit meta (share token) — no auth */
router.get('/welcome-kit/:token', async (req, res) => {
  try {
    const user = await db.findDoctorByWelcomeToken(req.params.token);
    const payload = db.welcomeKitPublicPayload(user);
    if (!payload) return res.status(404).json({ error: 'Welcome kit not found' });
    res.json(payload);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load welcome kit' });
  }
});

/** High-res QR PNG for booking URL (coordinator or public token) */
router.get('/:id/welcome-kit/qr.png', async (req, res) => {
  try {
    const user = await db.findUserById(req.params.id);
    if (!user || user.role !== 'doctor' || user.verification_status !== 'approved') {
      return res.status(404).json({ error: 'Doctor not found' });
    }
    const authHeader = req.headers.authorization || '';
    const tokenOk = String(req.query.token || '') === String(user.welcome_kit_share_token || '');
    let coordinatorOk = false;
    if (authHeader.startsWith('Bearer ')) {
      try {
        const jwt = require('jsonwebtoken');
        const { JWT_SECRET } = require('../config');
        const payload = jwt.verify(authHeader.slice(7), JWT_SECRET);
        coordinatorOk = payload.role === 'coordinator' || payload.id === user.id;
      } catch (_) {
        coordinatorOk = false;
      }
    }
    if (!tokenOk && !coordinatorOk) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const url = db.doctorPublicBookingUrl(user.username);
    const png = await QRCode.toBuffer(url, {
      type: 'png',
      width: 1024,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: { dark: '#0A5A63', light: '#FFFFFF' },
    });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Content-Disposition', `inline; filename="lavkare-${user.username || user.id}-qr.png"`);
    res.send(png);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to generate QR' });
  }
});

/** Doctor assigns coordinator by @username */
router.post('/me/coordinators', authRequired, requireRoles('doctor'), async (req, res) => {
  try {
    const username = String(req.body.username || '').trim();
    if (!username) return res.status(400).json({ error: 'Coordinator username required' });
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

/** Approve / reject doctor — unlocks Welcome Kit on approve */
router.patch('/:id/verify', authRequired, requireRoles('coordinator'), async (req, res) => {
  try {
    const status = String(req.body.status || req.body.approval_status || 'approved');
    const reason = req.body.reason || req.body.rejection_reason || req.body.rejectionReason || '';
    const doctor = await db.setDoctorApproval(req.params.id, {
      status,
      reason,
      actor: req.user,
    });
    res.json({
      doctor,
      welcomeKitUnlocked: status === 'approved',
      message: status === 'approved'
        ? 'Doctor approved — Welcome Kit is ready in the coordinator panel'
        : 'Doctor rejected',
    });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to verify doctor' });
  }
});

/** Update Welcome Kit delivery status / notes */
router.patch('/:id/welcome-kit', authRequired, requireRoles('coordinator'), async (req, res) => {
  try {
    const doctor = await db.updateWelcomeKit(req.params.id, {
      welcomeKitStatus: req.body.welcome_kit_status || req.body.welcomeKitStatus,
      welcomeKitNotes: req.body.welcome_kit_notes != null ? req.body.welcome_kit_notes : req.body.welcomeKitNotes,
      welcomeKitDeliveredAt: req.body.welcome_kit_delivered_at || req.body.welcomeKitDeliveredAt,
    }, req.user);
    res.json({ doctor });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to update welcome kit' });
  }
});

/** Coordinator kit payload for one doctor (includes share token + support contacts) */
router.get('/:id/welcome-kit', authRequired, requireRoles('coordinator'), async (req, res) => {
  try {
    const user = await db.findUserById(req.params.id);
    if (!user || user.role !== 'doctor') return res.status(404).json({ error: 'Doctor not found' });
    if (user.verification_status !== 'approved') {
      return res.status(400).json({ error: 'Welcome Kit unlocks only after approval' });
    }
    // Ensure token exists
    let doctor = db.publicDoctorCard(user, { revealPayout: true, includeWelcomeToken: true });
    if (!doctor.welcomeKitShareToken) {
      doctor = await db.updateWelcomeKit(user.id, { welcomeKitStatus: user.welcome_kit_status || 'ready' }, req.user);
    }
    const origin = String(FRONTEND_ORIGIN || 'https://lavkare.in').replace(/\/$/, '');
    res.json({
      doctor,
      supportWhatsApp: SUPPORT_WHATSAPP,
      supportEmail: SUPPORT_EMAIL,
      frontendOrigin: origin,
      logoUrl: `${origin}/assets/lavkare-logo.png`,
      profileUrl: doctor.profileUrl,
      shareUrl: `${origin}/welcome-kit/${doctor.welcomeKitShareToken}`,
      qrPngUrl: `/api/doctors/${encodeURIComponent(doctor.id)}/welcome-kit/qr.png`,
    });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to load welcome kit' });
  }
});

router.get('/:id', authRequired, async (req, res) => {
  try {
    const user = await db.findUserById(req.params.id);
    if (!user || user.role !== 'doctor') return res.status(404).json({ error: 'Doctor not found' });
    if (req.user.role === 'patient' && user.verification_status !== 'approved') {
      return res.status(404).json({ error: 'Doctor not found' });
    }
    const reveal = req.user.role === 'coordinator' || req.user.id === user.id;
    res.json({
      doctor: db.publicDoctorCard(user, {
        revealPayout: reveal,
        includeWelcomeToken: req.user.role === 'coordinator',
      }),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load doctor' });
  }
});

module.exports = router;
