'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { JWT_SECRET, JWT_EXPIRES, POLICY_VERSION, WHATSAPP_CLOUD_ENABLED, GOOGLE_CLIENT_ID } = require('../config');
const db = require('../db');
const { authRequired, clientMeta } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');
const { normalizeUsername, isValidUsername, suggestUsername } = require('../username');
const { runDoctorVerification } = require('../doctorVerify');
const { normalizeIndianPhone } = require('../phone');
const { isWhatsAppCloudReady, sendWhatsAppOtp } = require('../whatsapp');
const { googleAuthConfigured, verifyGoogleIdToken } = require('../googleAuth');

const router = express.Router();
const OTP_COOLDOWN_SECONDS = 45;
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
const otpSendLimiter = createRateLimiter({
  windowMs: 60 * 60_000,
  max: 5,
  keyFn: (req) => {
    const phone = normalizeIndianPhone(req.body?.phone || '') || 'unknown';
    const ip = req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || req.ip || '';
    return `otp-send:${phone}:${ip}`;
  },
});
const otpVerifyLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  keyFn: (req) => `otp-verify:${req.ip || ''}`,
});

function requirePhoneVerificationToken(body) {
  if (!WHATSAPP_CLOUD_ENABLED || !isWhatsAppCloudReady()) return { phoneVerified: false };
  const token = String(body.phoneVerificationToken || '').trim();
  if (!token) {
    const err = new Error('WhatsApp OTP verification is required — verify your mobile number first');
    err.status = 400;
    throw err;
  }
  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch (_) {
    const err = new Error('Phone verification expired or invalid — please verify WhatsApp OTP again');
    err.status = 401;
    throw err;
  }
  if (payload.purpose !== 'phone_verification' || !payload.phone_e164) {
    const err = new Error('Invalid phone verification token');
    err.status = 401;
    throw err;
  }
  const submitted = normalizeIndianPhone(body.phone);
  if (!submitted || submitted !== payload.phone_e164) {
    const err = new Error('Verified phone does not match the submitted mobile number');
    err.status = 400;
    throw err;
  }
  return { phoneVerified: true, phoneE164: submitted };
}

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

router.get('/config', (_req, res) => {
  res.json({
    available: googleAuthConfigured(),
    googleClientId: googleAuthConfigured() ? GOOGLE_CLIENT_ID : '',
    googleSignIn: googleAuthConfigured(),
    whatsappOtpEnabled: !!(WHATSAPP_CLOUD_ENABLED && isWhatsAppCloudReady()),
    whatsappCloudEnabled: !!WHATSAPP_CLOUD_ENABLED,
  });
});

router.post('/send-whatsapp-otp', otpSendLimiter, async (req, res) => {
  try {
    if (!WHATSAPP_CLOUD_ENABLED || !isWhatsAppCloudReady()) {
      return res.status(503).json({
        error: 'WhatsApp OTP is disabled',
        available: false,
        whatsappCloudEnabled: !!WHATSAPP_CLOUD_ENABLED,
      });
    }
    const phoneE164 = normalizeIndianPhone(req.body?.phone);
    if (!phoneE164) {
      return res.status(400).json({ error: 'Enter a valid Indian mobile number (10 digits, starting with 6–9)' });
    }
    const existing = await db.findUserByPhone(phoneE164);
    if (existing) {
      return res.status(409).json({ error: 'This mobile number is already registered — sign in instead' });
    }
    const latest = await db.getLatestPhoneOtp(phoneE164);
    if (latest?.last_sent_at) {
      const elapsed = (Date.now() - new Date(latest.last_sent_at).getTime()) / 1000;
      if (elapsed < OTP_COOLDOWN_SECONDS) {
        const wait = Math.ceil(OTP_COOLDOWN_SECONDS - elapsed);
        return res.status(429).json({
          error: `Please wait ${wait}s before requesting another OTP`,
          cooldownSeconds: wait,
        });
      }
    }
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const hourly = await db.countPhoneOtpsSince(phoneE164, hourAgo);
    if (hourly >= 5) {
      return res.status(429).json({ error: 'Too many OTP requests for this number — try again in an hour' });
    }
    const { otpCode } = await db.createPhoneOtp(phoneE164);
    const sent = await sendWhatsAppOtp(phoneE164, otpCode);
    return res.json({
      sent: true,
      cooldownSeconds: OTP_COOLDOWN_SECONDS,
      messageId: sent.messageId || undefined,
    });
  } catch (err) {
    console.error(err);
    return res.status(err.status || 500).json({
      error: err.message || 'Failed to send WhatsApp OTP',
      meta: err.metaBody || undefined,
    });
  }
});

router.post('/verify-whatsapp-otp', otpVerifyLimiter, async (req, res) => {
  try {
    if (!WHATSAPP_CLOUD_ENABLED || !isWhatsAppCloudReady()) {
      return res.status(503).json({
        error: 'WhatsApp OTP is disabled',
        available: false,
      });
    }
    const phoneE164 = normalizeIndianPhone(req.body?.phone);
    const otp = String(req.body?.otp || req.body?.code || '').trim();
    if (!phoneE164) {
      return res.status(400).json({ error: 'Enter a valid Indian mobile number' });
    }
    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).json({ error: 'Enter the 6-digit OTP from WhatsApp' });
    }
    await db.verifyAndConsumePhoneOtp(phoneE164, otp);
    const phoneVerificationToken = jwt.sign(
      { purpose: 'phone_verification', phone_e164: phoneE164 },
      JWT_SECRET,
      { expiresIn: '15m' }
    );
    return res.json({
      verified: true,
      phone: phoneE164,
      phoneVerificationToken,
      expiresInSeconds: 15 * 60,
    });
  } catch (err) {
    console.error(err);
    return res.status(err.status || 500).json({
      error: err.message || 'OTP verification failed',
      attemptsLeft: err.attemptsLeft,
    });
  }
});

router.post('/google', authLimiter, async (req, res) => {
  try {
    if (!googleAuthConfigured()) {
      return res.json({ available: false, error: 'Google Sign-In is not configured' });
    }
    const body = req.body || {};
    const profile = await verifyGoogleIdToken(body.credential || body.idToken || body.token);
    if (!profile.email) {
      return res.status(400).json({ error: 'Google account did not provide an email' });
    }
    let role = String(body.role || 'patient').toLowerCase();
    if (role === 'coordinator') {
      return res.status(403).json({ error: 'Coordinator accounts cannot be self-registered via Google' });
    }
    if (!['patient', 'doctor'].includes(role)) role = 'patient';

    let user = await db.findUserByGoogleSub(profile.sub);
    if (!user) user = await db.findUserByEmail(profile.email);

    if (user) {
      // Link Google identity to existing account (email match)
      const patch = {};
      if (!user.google_sub) patch.googleSub = profile.sub;
      if (profile.picture && !user.picture_url) patch.pictureUrl = profile.picture;
      if (profile.name && !user.name) patch.name = profile.name;
      if (Object.keys(patch).length) {
        await db.updateUser(user.id, patch, { id: user.id, role: user.role });
        user = await db.findUserById(user.id);
      }
      const token = signUser(user);
      await db.audit({ id: user.id, role: user.role }, 'auth.google_login', { email: user.email });
      const needsDoctorDeclaration = user.role === 'doctor'
        && !(await db.hasConsent(user.id, 'doctor_declaration', POLICY_VERSION));
      return res.json({
        available: true,
        isNew: false,
        token,
        user: db.publicUser(user, { revealPayout: true }),
        needsDoctorDeclaration,
        needsPhone: !normalizeIndianPhone(user.phone),
        policyVersion: POLICY_VERSION,
      });
    }

    // New Google user
    if (role === 'doctor') {
      // Doctor still needs registration/certificate fields — hand profile back to the form.
      return res.json({
        available: true,
        isNew: true,
        needsDoctorSignup: true,
        googleProfile: {
          sub: profile.sub,
          email: profile.email,
          name: profile.name,
          picture: profile.picture,
        },
        message: 'Continue doctor registration with your Google account linked',
      });
    }

    const privacyOk = !!(body.privacyConsent || body.termsAccepted || body.dpdpConsent || body.acceptedPrivacy);
    if (!privacyOk) {
      return res.status(400).json({
        error: 'Accept Privacy Policy and Terms to create a LavKare account with Google',
        needsPrivacyConsent: true,
        googleProfile: {
          sub: profile.sub,
          email: profile.email,
          name: profile.name,
          picture: profile.picture,
        },
      });
    }

    const phoneE164 = normalizeIndianPhone(body.phone) || '';
    user = await db.createUser({
      email: profile.email,
      name: profile.name || profile.email.split('@')[0],
      role: 'patient',
      phone: phoneE164 || undefined,
      googleSub: profile.sub,
      pictureUrl: profile.picture,
      username: body.username,
      phoneVerified: false,
    });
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
    await db.audit({ id: user.id, role: user.role }, 'auth.google_register', { email: user.email });
    const token = signUser(user);
    return res.status(201).json({
      available: true,
      isNew: true,
      token,
      user: db.publicUser(user),
      needsPhone: !normalizeIndianPhone(user.phone),
      policyVersion: POLICY_VERSION,
      message: 'Account created with Google',
    });
  } catch (err) {
    console.error(err);
    return res.status(err.status || 500).json({
      available: googleAuthConfigured(),
      error: err.message || 'Google Sign-In failed',
    });
  }
});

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

    let googleProfile = null;
    if (body.googleCredential || body.credential) {
      googleProfile = await verifyGoogleIdToken(body.googleCredential || body.credential);
    }

    const phoneGate = requirePhoneVerificationToken(body);
    const phoneE164 = phoneGate.phoneE164 || normalizeIndianPhone(body.phone) || '';
    if (!phoneE164) {
      return res.status(400).json({ error: 'Enter a valid Indian mobile number (10 digits, starting with 6–9)' });
    }
    if (WHATSAPP_CLOUD_ENABLED && isWhatsAppCloudReady() && phoneE164) {
      const taken = await db.findUserByPhone(phoneE164);
      if (taken) {
        return res.status(409).json({ error: 'This mobile number is already registered — sign in instead' });
      }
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
    if (!googleProfile && (!body.password || String(body.password).length < 6)) {
      return res.status(400).json({ error: 'Password must be at least 6 characters (or Continue with Google)' });
    }
    let user = await db.createUser({
      email: (googleProfile && googleProfile.email) || body.email,
      password: body.password,
      name: body.name || (googleProfile && googleProfile.name) || '',
      role,
      username: body.username,
      phone: phoneE164 || body.phone,
      phoneVerified: phoneGate.phoneVerified,
      googleSub: googleProfile ? googleProfile.sub : undefined,
      pictureUrl: googleProfile ? googleProfile.picture : undefined,
      qualification: body.qualification,
      specialization: body.specialization,
      registrationNumber: body.registrationNumber,
      registrationCouncil: body.registrationCouncil,
      registrationYear: body.registrationYear,
      medicalStream: body.medicalStream,
      hprId: body.hprId,
      certificateUrls,
      clinicName: body.clinicName,
      clinicAddress: body.clinicAddress,
      clinicTimings: body.clinicTimings,
      clinicMapsUrl: body.clinicMapsUrl || body.googleMapsUri,
      googlePlaceId: body.googlePlaceId,
      googleMapsUri: body.googleMapsUri,
      googleProfileLinked: body.googleProfileLinked,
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
    const identifier = String(req.body.email || req.body.identifier || req.body.username || '').trim();
    const password = String(req.body.password || '');
    if (!identifier || !password) {
      return res.status(400).json({ error: 'Email/username/mobile and password are required' });
    }
    const user = await db.findUserByLogin(identifier);
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    const token = signUser(user);
    await db.audit({ id: user.id, role: user.role }, 'auth.login', {
      email: user.email || null,
      username: user.username || null,
    });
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
      user: db.publicUser(user, { revealPayout: true }),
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
    const body = req.body || {};
    // Phone updates never require WhatsApp OTP (format validation only).
    if (body.phone != null && String(body.phone).trim()) {
      const phone = normalizeIndianPhone(body.phone);
      if (!phone) {
        return res.status(400).json({ error: 'Enter a valid Indian mobile number (10 digits, starting with 6–9)' });
      }
      body.phone = phone;
      // Saving a number without OTP does not mark it WhatsApp-verified
      if (body.phoneVerified == null) body.phoneVerified = false;
    }
    const updated = await db.updateUser(req.user.id, body, req.user);
    if (!updated) return res.status(404).json({ error: 'Not found' });
    res.json({ user: updated });
  } catch (err) {
    console.error(err);
    if (String(err.message || '').includes('unique') || err.code === '23505') {
      return res.status(409).json({ error: 'Username already taken' });
    }
    res.status(err.status || 500).json({ error: err.message || 'Failed to update profile' });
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
