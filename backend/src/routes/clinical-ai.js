'use strict';

/**
 * POST /api/clinical-ai
 * Doctor-only JWT required. GEMINI_API_KEY from env (never hardcoded).
 * Rate-limited per user. Falls back to deterministic responses if Gemini unavailable.
 */
const express = require('express');
const { GEMINI_API_KEY } = require('../config');
const { authRequired, requireRoles } = require('../middleware/auth');
const db = require('../db');

const router = express.Router();
const MODEL = 'gemini-2.5-flash';

const FALLBACK_LABS = [
  { name: 'Hemoglobin', value: '10.8', unit: 'g/dL', flag: 'Low' },
  { name: 'HbA1c', value: '7.9', unit: '%', flag: 'High' },
  { name: 'TSH', value: '4.1', unit: 'mIU/L', flag: 'Normal' },
  { name: 'Vitamin D', value: '14', unit: 'ng/mL', flag: 'Low' },
];

const hits = new Map();
function rateLimit(userId) {
  const now = Date.now();
  const entry = hits.get(userId) || { count: 0, reset: now + 60_000 };
  if (now > entry.reset) {
    entry.count = 0;
    entry.reset = now + 60_000;
  }
  entry.count += 1;
  hits.set(userId, entry);
  return entry.count > 30;
}

router.post('/', authRequired, requireRoles('doctor'), async (req, res) => {
  try {
    if (rateLimit(req.user.id)) return res.status(429).json({ error: 'Rate limit exceeded' });
    const body = req.body || {};
    await db.audit(req.user, 'clinical_ai.' + (body.action || 'unknown'), {});

    if (!GEMINI_API_KEY) {
      if (body.action === 'extractLabValuesFromReport') {
        return res.json({ labs: FALLBACK_LABS, source: 'fallback' });
      }
      if (body.action === 'polishClinicalAdvice') {
        const notes = String(body.notes || '').trim();
        return res.json({
          text: notes
            ? `Clinical advice: ${notes}. Follow medicines as prescribed and review if symptoms worsen.`
            : 'Rest, hydrate, and follow prescribed medicines.',
          source: 'fallback',
        });
      }
      return res.status(400).json({ error: 'Unknown action' });
    }

    let prompt = '';
    if (body.action === 'extractLabValuesFromReport') {
      prompt = `Extract key lab values from this clinical report text. Return ONLY compact JSON: {"labs":[{"name":"","value":"","unit":"","flag":"Low|High|Normal"}]}. Text:\n${String(body.input || '').slice(0, 6000)}`;
    } else if (body.action === 'polishClinicalAdvice') {
      prompt = `Expand this doctor's shorthand into clear patient-friendly clinical advice (2-4 short sentences). Return ONLY JSON: {"text":""}. Notes:\n${String(body.notes || '')}`;
    } else {
      return res.status(400).json({ error: 'Unknown action' });
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 512 },
      }),
    });
    if (!resp.ok) throw new Error(`Gemini ${resp.status}`);
    const data = await resp.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : null;
    if (!parsed) throw new Error('Bad model JSON');
    return res.json({ ...parsed, source: 'gemini' });
  } catch (err) {
    console.error(err);
    const body = req.body || {};
    if (body.action === 'extractLabValuesFromReport') {
      return res.json({ labs: FALLBACK_LABS, source: 'fallback', error: String(err.message || err) });
    }
    return res.json({
      text: `Clinical advice: ${String(body.notes || 'Follow prescribed care').trim()}.`,
      source: 'fallback',
      error: String(err.message || err),
    });
  }
});

module.exports = router;
