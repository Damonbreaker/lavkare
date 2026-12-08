'use strict';

const express = require('express');
const QRCode = require('qrcode');
const db = require('../db');
const { authRequired, requireRoles } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/rateLimit');
const { runDoctorVerification } = require('../doctorVerify');
const {
  SUPPORT_WHATSAPP,
  SUPPORT_EMAIL,
  FRONTEND_ORIGIN,
  GEMINI_API_KEY,
  OPENAI_API_KEY,
} = require('../config');
const places = require('../googlePlaces');

const router = express.Router();

const placesRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 15,
  keyFn: (req) => {
    const uid = req.user && req.user.id ? `u:${req.user.id}` : '';
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'ip';
    return `places:${uid || ip}`;
  },
});

const extractRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  keyFn: (req) => `extract:${(req.user && req.user.id) || req.ip || 'anon'}`,
});

/** Soft-auth: attach user if Bearer present, else continue anonymously (registration). */
function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return next();
  try {
    const jwt = require('jsonwebtoken');
    const { JWT_SECRET } = require('../config');
    req.user = jwt.verify(header.slice(7), JWT_SECRET);
  } catch (_) {
    /* ignore */
  }
  return next();
}

function parseDataUrl(dataUrl) {
  const m = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  return { mime: m[1], base64: m[2] };
}

async function extractLetterheadWithVision(imageDataUrl) {
  const parsed = parseDataUrl(imageDataUrl);
  if (!parsed) {
    const err = new Error('imageDataUrl must be a data:image/...;base64,... URL');
    err.status = 400;
    throw err;
  }
  const prompt = `You extract Indian doctor prescription pad / letterhead fields from an image.
Return ONLY JSON with keys:
{"clinic_name":"","clinic_address":"","qualification":"","registration_number":"","phone":"","doctor_name":""}
Use empty string when unknown. Do not invent registration numbers.`;

  if (GEMINI_API_KEY) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            { inlineData: { mimeType: parsed.mime, data: parsed.base64 } },
          ],
        }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 512 },
      }),
    });
    if (!resp.ok) throw new Error(`Gemini vision ${resp.status}`);
    const data = await resp.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Bad model JSON');
    return { fields: JSON.parse(jsonMatch[0]), source: 'gemini' };
  }

  if (OPENAI_API_KEY) {
    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: imageDataUrl } },
            ],
          },
        ],
        temperature: 0.1,
        max_tokens: 512,
      }),
    });
    if (!resp.ok) throw new Error(`OpenAI vision ${resp.status}`);
    const data = await resp.json();
    const text = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Bad model JSON');
    return { fields: JSON.parse(jsonMatch[0]), source: 'openai' };
  }

  return { available: false, fields: null, source: 'none' };
}

/** Availability probe — never exposes the API key */
router.get('/google-places/status', optionalAuth, async (_req, res) => {
  try {
    const usage = await db.getPlacesUsageSnapshot();
    const configured = places.placesConfigured();
    const searchLeft = Math.max(0, (usage.caps.search || 0) - (usage.textSearchCount || 0));
    const detailsLeft = Math.max(0, (usage.caps.details || 0) - (usage.placeDetailsCount || 0));
    res.json({
      available: configured && searchLeft > 0 && detailsLeft > 0,
      configured,
      limitReached: configured && (searchLeft <= 0 || detailsLeft <= 0),
      monthKey: usage.monthKey,
    });
  } catch (err) {
    console.error(err);
    res.json({ available: false, configured: false, limitReached: false });
  }
});

/**
 * Places Text Search (Pro-tier field mask) — rate limited 15/hr.
 * Open during doctor registration (optional auth) and profile setup.
 */
router.get('/google-search', optionalAuth, placesRateLimit, async (req, res) => {
  try {
    if (!places.placesConfigured()) {
      return res.json({ available: false, limitReached: false, results: [] });
    }
    const q = String(req.query.q || '').trim();
    if (q.length < 3) return res.status(400).json({ error: 'Search query too short' });
    const out = await places.textSearch(q, { consumeQuota: db.consumePlacesQuota });
    res.json(out);
  } catch (err) {
    console.error('[places search]', err.message || err);
    res.status(err.status && err.status < 500 ? err.status : 502).json({
      error: 'Google clinic search failed',
      available: places.placesConfigured(),
      limitReached: false,
      results: [],
    });
  }
});

/** Place Details + safe photo URIs (no API key leakage) */
router.get('/google-place/:placeId', optionalAuth, placesRateLimit, async (req, res) => {
  try {
    if (!places.placesConfigured()) {
      return res.json({ available: false, limitReached: false, place: null });
    }
    const out = await places.placeDetails(req.params.placeId, {
      consumeQuota: db.consumePlacesQuota,
      maxPhotos: 3,
      useCache: true,
    });
    res.json(out);
  } catch (err) {
    console.error('[places details]', err.message || err);
    res.status(err.status && err.status < 500 ? err.status : 502).json({
      error: 'Google place details failed',
      available: places.placesConfigured(),
      limitReached: false,
      place: null,
    });
  }
});

/**
 * AI Prescription Pad / Letterhead extractor (Vision).
 * Falls back to { available: false } when no GEMINI/OPENAI key.
 */
router.post('/extract-letterhead', authRequired, requireRoles('doctor'), extractRateLimit, async (req, res) => {
  try {
    if (!GEMINI_API_KEY && !OPENAI_API_KEY) {
      return res.json({
        available: false,
        fields: null,
        message: 'Vision extraction not configured — use manual letterhead upload',
      });
    }
    const imageDataUrl = req.body.imageDataUrl || req.body.image || '';
    const out = await extractLetterheadWithVision(imageDataUrl);
    if (out.available === false) {
      return res.json(out);
    }
    const f = out.fields || {};
    res.json({
      available: true,
      source: out.source,
      fields: {
        clinicName: f.clinic_name || f.clinicName || '',
        clinicAddress: f.clinic_address || f.clinicAddress || '',
        qualification: f.qualification || '',
        registrationNumber: f.registration_number || f.registrationNumber || '',
        phone: f.phone || '',
        doctorName: f.doctor_name || f.doctorName || '',
      },
      /** Caller may also set the uploaded image as custom letterhead banner */
      useAsLetterheadBanner: true,
    });
  } catch (err) {
    console.error('[extract-letterhead]', err.message || err);
    res.status(err.status || 500).json({ error: err.message || 'Letterhead extraction failed' });
  }
});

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
    const doctor = db.publicDoctorCard(user);
    let google = null;
    if (doctor.googleProfileLinked && doctor.googlePlaceId && places.placesConfigured()) {
      try {
        const out = await places.getCachedPlaceForPublic(doctor.googlePlaceId, db.consumePlacesQuota);
        if (out.place) {
          google = {
            rating: out.place.rating,
            userRatingCount: out.place.userRatingCount,
            reviews: out.place.reviews || [],
            photos: out.place.photos || [],
            googleMapsUri: out.place.googleMapsUri || doctor.googleMapsUri || '',
            attribution: 'Powered by Google',
            cached: !!out.cached,
          };
        }
      } catch (err) {
        console.warn('[places public cache]', err.message || err);
      }
    }
    res.json({ doctor, google });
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
      color: { dark: '#0D5C5C', light: '#FFFFFF' },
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
