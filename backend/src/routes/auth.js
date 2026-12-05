'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { JWT_SECRET, JWT_EXPIRES, POLICY_VERSION } = require('../config');
const db = require('../db');
const { authRequired, clientMeta } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');
const { normalizeUsername, isValidUsername, suggestUsername } = require('../username');
const { runDoctorVerification } = require('../doctorVerify');

const router = express.Router();
const authLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  keyFn: (req) => `auth:${req.ip || ''}:${String(req.body?.email || '').toLowerCase()}`,
});
const checkUserLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 60,
  keyFn: (req) => `check-user:${req.ip || ''}`,
});

router.get('/check-username', checkUserLimiter, async (req, res) => {
  try {
    const raw = String(req.query.username || '');
    const username = normalizeUsername(raw);
    if (!username || username.length < 3) {
      return res.json({ available: false, suggestion: suggestUsername(raw || 'doctor', () => false) });
    }
    if (!isValidUsername(username)) {
      return res.json({
        available: false,
        suggestion: suggestUsername(username, () => false),
        error: 'Use 3–32 chars: lowercase letters, numbers, . and _ only',
      });
    }
    const taken = await db.findUserByUsername(username);
    if (!taken) return res.json({ available: true });
    const suggestion = suggestUsername(username, (candidate) => false);
    // Prefer a suggestion that is actually free
    let free = suggestion;
    for (let i = 1; i <= 40; i += 1) {
      const candidate = `${username.slice(0, 28)}${i}`;
      if (!(await db.findUserByUsername(candidate))) {
        free = candidate;
        break;
      }
    }
    return res.json({ available: false, suggestion: free });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Username check failed' });
  }
});

function signUser(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      username: user.username || null,
      verificationStatus: user.verification_status || null,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES }
  );
}

router.post('/register', authLimiter, async (req, res) => {
  try {
    const body = req.body || {};
    const role = String(body.role || 'patient');
    if (role === 'coordinator') {
      return res.status(403).json({
        error: 'Coordinator accounts cannot be self-registered. Ask an existing coordinator/admin to provision access.',
      });
    }
    if (!['patient', 'doctor'].includes(role)) {
      return res.status(400).json({ error: 'Role must be patient or doctor' });
    }
    const privacyOk = !!(body.privacyConsent || body.termsAccepted || body.dpdpConsent);
    if (!privacyOk) {
      return res.status(400).json({
        error: 'You must accept the Privacy Policy and Terms (DPDP consent) to create an account',
      });
    }
    const certificateUrls = Array.isArray(body.certificateUrls) ? body.certificateUrls : [];
    if (role === 'doctor' && certificateUrls.length) {
      const cert = String(certificateUrls[0] || '');
      // Rough size gate: base64 data URLs ~4/3 of binary; 5MB binary ≈ 7MB string
      if (cert.length > 7_500_000) {
        return res.status(400).json({ error: 'Registration certificate must be JPG, PNG, or PDF under 5MB' });
      }
      if (!/^data:(image\/(jpeg|jpg|png)|application\/pdf);base64,/i.test(cert)) {
        return res.status(400).json({ error: 'Certificate must be JPG, PNG, or PDF' });
      }
    }
    let user = await db.createUser({
      email: body.email,
      password: body.password,
      name: body.name,
      role,
      username: body.username,
      phone: body.phone,
      qualification: body.qualification,
      specialization: body.specialization,
      registrationNumber: body.registrationNumber,
      registrationCouncil: body.registrationCouncil,
      registrationYear: body.registrationYear,
      medicalStream: body.medicalStream,
      hprId: body.hprId,
      certificateUrls,
    });
    if (role === 'doctor') {
      try {
        const verificationMeta = await runDoctorVerification(user);
        await db.updateUser(user.id, { verificationMeta }, { id: user.id, role: user.role });
        user = await db.findUserById(user.id);
      } catch (verifyErr) {
        console.warn('Doctor auto-verify failed (non-blocking):', verifyErr.message || verifyErr);
      }
    }
    const meta = clientMeta(req);
    await db.createConsent({
      userId: user.id,
      role: user.role,
      appointmentId: null,
      consentType: 'dpdp_privacy',
      policyVersion: body.policyVersion || POLICY_VERSION,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    await db.audit({ id: user.id, role: user.role }, 'auth.register', { email: user.email });
    const token = signUser(user);
    const needsDoctorDeclaration = user.role === 'doctor';
    return res.status(201).json({
      token,
      user: db.publicUser(user),
      needsDoctorDeclaration,
      policyVersion: POLICY_VERSION,
      message: user.role === 'doctor'
        ? 'Account created. A coordinator must approve your registration before clinical features unlock.'
        : 'Account created',
    });
  } catch (err) {
    console.error(err);
    if (err.code === '23505' || String(err.message || '').toLowerCase().includes('unique')) {
      return res.status(409).json({ error: 'Username already taken — please choose another' });
    }
    return res.status(err.status || 500).json({ error: err.message || 'Registration failed' });
  }
});

router.post('/login', authLimiter, async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
    const user = await db.findUserByEmail(email);
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    const token = signUser(user);
    await db.audit({ id: user.id, role: user.role }, 'auth.login', { email });
    const needsDoctorDeclaration = user.role === 'doctor'
      && !(await db.hasConsent(user.id, 'doctor_declaration', POLICY_VERSION));
    return res.json({
      token,
      user: db.publicUser(user),
      needsDoctorDeclaration,
      policyVersion: POLICY_VERSION,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Login failed' });
  }
});

router.get('/me', authRequired, async (req, res) => {
  try {
    const user = await db.findUserById(req.user.id);
    if (!user) return res.status(404).json({ error: 'Not found' });
    const payload = {
      user: db.publicUser(user),
      policyVersion: POLICY_VERSION,
      needsDoctorDeclaration: false,
    };
    if (user.role === 'doctor') {
      payload.coordinators = await db.listDoctorCoordinators(user.id);
      payload.needsDoctorDeclaration = !(await db.hasConsent(user.id, 'doctor_declaration', POLICY_VERSION));
    }
    if (user.role === 'coordinator') {
      payload.doctors = await db.listCoordinatorDoctors(user.id);
    }
    payload.consents = await db.listUserConsents(user.id);
    res.json(payload);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load profile' });
  }
});

router.patch('/me', authRequired, async (req, res) => {
  try {
    const updated = await db.updateUser(req.user.id, req.body || {}, req.user);
    if (!updated) return res.status(404).json({ error: 'Not found' });
    res.json({ user: updated });
  } catch (err) {
    console.error(err);
    if (String(err.message || '').includes('unique') || err.code === '23505') {
      return res.status(409).json({ error: 'Username already taken' });
    }
    res.status(500).json({ error: 'Failed to update profile' });
  }
});

router.post('/consent', authRequired, async (req, res) => {
  try {
    const meta = clientMeta(req);
    const consentType = String(req.body.consentType || 'dpdp_privacy');
    const allowed = [
      'doctor_onboarding', 'doctor_declaration',
      'patient_booking', 'patient_telemedicine', 'patient_payment_honesty',
      'dpdp_privacy',
    ];
    if (!allowed.includes(consentType)) {
      return res.status(400).json({ error: 'Invalid consent type' });
    }
    if (consentType === 'doctor_declaration' && req.user.role !== 'doctor') {
      return res.status(403).json({ error: 'Doctor declaration only for doctors' });
    }
    if (!req.body.accepted) {
      return res.status(400).json({ error: 'Consent must be explicitly accepted (accepted: true)' });
    }
    const consent = await db.createConsent({
      userId: req.user.id,
      role: req.user.role,
      appointmentId: req.body.appointmentId || null,
      consentType,
      policyVersion: req.body.policyVersion || POLICY_VERSION,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    // Also record linked doctor_onboarding alias for declaration
    if (consentType === 'doctor_declaration') {
      await db.createConsent({
        userId: req.user.id,
        role: req.user.role,
        appointmentId: null,
        consentType: 'doctor_onboarding',
        policyVersion: req.body.policyVersion || POLICY_VERSION,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    }
    res.status(201).json({ consent, policyVersion: POLICY_VERSION });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to record consent' });
  }
});

module.exports = router;
