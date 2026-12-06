'use strict';

/**
 * POST /api/clinical-ai
 * Modes: triage | soap | rx_safety | extractLabValuesFromReport | polishClinicalAdvice
 * Doctors must be verification_status=approved. Patients may use triage only.
 */
const express = require('express');
const { GEMINI_API_KEY } = require('../config');
const { authRequired } = require('../middleware/auth');
const db = require('../db');
const { localSmartInstructions } = require('../rxShorthand');
const { checkScheduleX } = require('../medicineReference');

const router = express.Router();
const MODEL = 'gemini-2.5-flash';

const FALLBACK_LABS = [
  { name: 'Hemoglobin', value: '10.8', unit: 'g/dL', flag: 'Low' },
  { name: 'HbA1c', value: '7.9', unit: '%', flag: 'High' },
  { name: 'TSH', value: '4.1', unit: 'mIU/L', flag: 'Normal' },
  { name: 'Vitamin D', value: '14', unit: 'ng/mL', flag: 'Low' },
];

/** Illustrative Schedule X / narcotic-adjacent names for telemedicine safety checks (demo list). */
const PROHIBITED_RX = [
  { pattern: /\bmorphine\b/i, reason: 'Narcotic analgesic — not permitted via telemedicine without in-person evaluation' },
  { pattern: /\bfentanyl\b/i, reason: 'Schedule X / narcotic — prohibited on teleconsult' },
  { pattern: /\bpethidine\b|\bmeperidine\b/i, reason: 'Narcotic — prohibited on teleconsult' },
  { pattern: /\bbuprenorphine\b/i, reason: 'Narcotic / Schedule X — prohibited on teleconsult' },
  { pattern: /\btramadol\b/i, reason: 'Opioid — exercise extreme caution; often restricted on teleconsult' },
  { pattern: /\bketamine\b/i, reason: 'Schedule X — prohibited on teleconsult' },
  { pattern: /\balprazolam\b|\bdiazepam\b|\bclonazepam\b|\blorazepam\b|\bnitrazepam\b/i, reason: 'Benzodiazepine (Schedule H/H1) — telemedicine restrictions apply' },
  { pattern: /\bzolpidem\b|\bzopiclone\b/i, reason: 'Sedative-hypnotic — restricted on teleconsult' },
  { pattern: /\bcodeine\b/i, reason: 'Opioid-containing — restricted on teleconsult' },
  { pattern: /\bphentermine\b|\bmodafinil\b/i, reason: 'CNS stimulant — restricted' },
];

const RED_FLAG_WORDS = [
  'chest pain', 'crushing pain', 'breathlessness', 'shortness of breath', 'unable to speak',
  'unconscious', 'seizure', 'stroke', 'paralysis', 'suicidal', 'bleeding heavily',
  'hemoptysis', 'hematemesis', 'anaphylaxis', 'severe allergic', 'pregnancy bleeding',
  'sudden vision loss', 'neck stiffness', 'high fever with rash', 'snake bite',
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
  return entry.count > 40;
}

function modeOf(body) {
  return String(body.mode || body.action || '').trim();
}

function localTriage(complaint) {
  const text = String(complaint || '').toLowerCase();
  const emergency_red_flag = RED_FLAG_WORDS.some((w) => text.includes(w));
  const bullets = [];
  if (text.includes('fever') || text.includes('bukhar')) {
    bullets.push('Feverish illness — note onset, peak temp, associated cough/rash.');
  }
  if (text.includes('cough') || text.includes('khansi')) {
    bullets.push('Respiratory symptoms — ask duration, sputum, SpO2 if available.');
  }
  if (text.includes('pain') || text.includes('dard')) {
    bullets.push('Pain complaint — clarify site, severity (1–10), radiation, relieving factors.');
  }
  if (text.includes('sugar') || text.includes('diabetes') || text.includes('bp') || text.includes('pressure')) {
    bullets.push('Chronic disease follow-up — review recent readings and adherence.');
  }
  if (!bullets.length) {
    bullets.push('Summarise chief complaint in patient\'s words and timeline.');
    bullets.push('Screen for red flags (breathing, bleeding, neurology, pregnancy).');
    bullets.push('Confirm meds/allergies before any prescription.');
  }
  while (bullets.length < 3) {
    bullets.push('Document vitals / home readings if patient can share.');
  }
  return {
    mode: 'triage',
    brief: bullets.slice(0, 3),
    emergency_red_flag,
    warning: emergency_red_flag
      ? 'Possible emergency red flag — advise nearest ER / emergency services; do not rely on teleconsult alone.'
      : null,
    source: 'fallback',
  };
}

function localSoap(notes) {
  const raw = String(notes || '').trim();
  return {
    mode: 'soap',
    soap: {
      subjective: raw || 'Patient reports symptoms as described in consult.',
      objective: 'Teleconsult — vitals/exam limited; document shared readings if any.',
      assessment: 'Clinical impression pending doctor confirmation.',
      plan: 'Medicines as prescribed; warning signs explained; follow-up as advised.',
    },
    patientAdvice: raw
      ? `Please follow: ${raw}. Rest, hydrate, and seek urgent care if symptoms worsen suddenly.`
      : 'Rest well, stay hydrated, and follow your doctor\'s advice. Seek emergency care if you feel suddenly worse.',
    source: 'fallback',
  };
}

function localRxSafety(body) {
  const draft = String(body.prescription || body.notes || '').trim();
  const allergies = String(body.allergies || '').toLowerCase();
  const hitsList = [];
  for (const p of PROHIBITED_RX) {
    if (p.pattern.test(draft)) {
      hitsList.push({ drugMatch: draft.match(p.pattern)?.[0] || 'match', reason: p.reason, severity: 'high' });
    }
  }
  if (allergies) {
    const tokens = allergies.split(/[,;/]+/).map((s) => s.trim()).filter(Boolean);
    for (const t of tokens) {
      if (t.length >= 3 && draft.toLowerCase().includes(t)) {
        hitsList.push({
          drugMatch: t,
          reason: `Possible allergy conflict with reported allergy: ${t}`,
          severity: 'high',
        });
      }
    }
  }
  return {
    mode: 'rx_safety',
    ok: hitsList.length === 0,
    issues: hitsList,
    guidance: hitsList.length
      ? 'Review flagged items against Indian Telemedicine Practice Guidelines before issuing Rx.'
      : 'No Schedule X / common narcotic flags detected on this draft (heuristic check only).',
    source: 'fallback',
  };
}

async function callGemini(prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 768 },
    }),
  });
  if (!resp.ok) throw new Error(`Gemini ${resp.status}`);
  const data = await resp.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('Bad model JSON');
  return JSON.parse(jsonMatch[0]);
}

router.post('/', authRequired, async (req, res) => {
  try {
    if (rateLimit(req.user.id)) return res.status(429).json({ error: 'Rate limit exceeded' });
    const body = req.body || {};
    const mode = modeOf(body);

    // Role gates
    if (['soap', 'rx_safety', 'extractLabValuesFromReport', 'polishClinicalAdvice', 'smart_instructions'].includes(mode)) {
      if (req.user.role !== 'doctor') return res.status(403).json({ error: 'Doctor only' });
      const user = await db.findUserById(req.user.id);
      if (!user || user.verification_status !== 'approved') {
        return res.status(403).json({
          error: 'Doctor account pending NMC/registration verification',
          verificationStatus: user?.verification_status || 'pending',
        });
      }
    } else if (mode === 'triage') {
      if (!['patient', 'doctor', 'coordinator'].includes(req.user.role)) {
        return res.status(403).json({ error: 'Forbidden' });
      }
    } else {
      return res.status(400).json({ error: 'Unknown mode. Use triage | soap | rx_safety | smart_instructions' });
    }

    await db.audit(req.user, 'clinical_ai.' + mode, {});

    // Deterministic fallbacks when no Gemini key
    if (!GEMINI_API_KEY) {
      if (mode === 'triage') return res.json(localTriage(body.complaint || body.input));
      if (mode === 'soap') return res.json(localSoap(body.notes || body.input));
      if (mode === 'rx_safety') return res.json(localRxSafety(body));
      if (mode === 'smart_instructions') {
        const result = localSmartInstructions(body);
        result.scheduleX = checkScheduleX((body.meds || []).map((m) => `${m.name || ''} ${m.generic || ''}`).join(' '));
        return res.json(result);
      }
      if (mode === 'extractLabValuesFromReport') return res.json({ labs: FALLBACK_LABS, source: 'fallback' });
      if (mode === 'polishClinicalAdvice') {
        return res.json({
          text: String(body.notes || '').trim()
            ? `Clinical advice: ${body.notes}. Follow medicines as prescribed and review if symptoms worsen.`
            : 'Rest, hydrate, and follow prescribed medicines.',
          source: 'fallback',
        });
      }
    }

    let prompt = '';
    if (mode === 'triage') {
      prompt = `You are a clinical triage assistant for Indian telemedicine (NOT a diagnosis).
Chief complaint (English/Hinglish): ${String(body.complaint || body.input || '').slice(0, 2000)}
Return ONLY JSON:
{"brief":["bullet1","bullet2","bullet3"],"emergency_red_flag":false,"warning":null}
brief = 3 short bullets for the doctor. Set emergency_red_flag true for ER-worthy red flags.`;
    } else if (mode === 'soap') {
      prompt = `Convert doctor shorthand into SOAP notes + simple patient advice for Indian OPD teleconsult.
Notes: ${String(body.notes || body.input || '').slice(0, 3000)}
Return ONLY JSON:
{"soap":{"subjective":"","objective":"","assessment":"","plan":""},"patientAdvice":""}`;
    } else if (mode === 'rx_safety') {
      prompt = `Check this draft prescription against Indian Telemedicine Practice Guidelines (no Schedule X/narcotics via teleconsult) and allergy conflicts.
Prescription: ${String(body.prescription || body.notes || '').slice(0, 3000)}
Allergies: ${String(body.allergies || 'none')}
Return ONLY JSON:
{"ok":true,"issues":[{"drugMatch":"","reason":"","severity":"high|medium"}],"guidance":""}`;
    } else if (mode === 'extractLabValuesFromReport') {
      prompt = `Extract key lab values. Return ONLY JSON: {"labs":[{"name":"","value":"","unit":"","flag":"Low|High|Normal"}]}. Text:\n${String(body.input || '').slice(0, 6000)}`;
    } else if (mode === 'polishClinicalAdvice') {
      prompt = `Expand doctor shorthand into clear patient-friendly advice (2-4 sentences). Return ONLY JSON: {"text":""}. Notes:\n${String(body.notes || '')}`;
    } else if (mode === 'smart_instructions') {
      prompt = `You are helping an Indian telemedicine doctor write clear patient instructions.
Diagnosis: ${String(body.diagnosis || '').slice(0, 200)}
Chief complaint: ${String(body.chiefComplaint || '').slice(0, 200)}
Medicines JSON: ${JSON.stringify(body.meds || []).slice(0, 4000)}
Extra advice: ${String(body.advice || '').slice(0, 500)}
Return ONLY JSON:
{"perMedicine":[{"medicine":"","instructions":"","warnings":[]}],"generalAdvice":["..."],"missingFields":["..."]}`;
    }

    try {
      const parsed = await callGemini(prompt);
      if (mode === 'smart_instructions') {
        parsed.scheduleX = checkScheduleX((body.meds || []).map((m) => `${m.name || ''} ${m.generic || ''}`).join(' '));
      }
      return res.json({ ...parsed, mode, source: 'gemini' });
    } catch (err) {
      console.error(err);
      if (mode === 'triage') return res.json({ ...localTriage(body.complaint || body.input), error: String(err.message || err) });
      if (mode === 'soap') return res.json({ ...localSoap(body.notes || body.input), error: String(err.message || err) });
      if (mode === 'rx_safety') return res.json({ ...localRxSafety(body), error: String(err.message || err) });
      if (mode === 'smart_instructions') {
        const result = localSmartInstructions(body);
        result.scheduleX = checkScheduleX((body.meds || []).map((m) => `${m.name || ''} ${m.generic || ''}`).join(' '));
        result.error = String(err.message || err);
        return res.json(result);
      }
      if (mode === 'extractLabValuesFromReport') {
        return res.json({ labs: FALLBACK_LABS, source: 'fallback', error: String(err.message || err) });
      }
      return res.json({
        text: `Clinical advice: ${String(body.notes || 'Follow prescribed care').trim()}.`,
        source: 'fallback',
        error: String(err.message || err),
      });
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Clinical AI failed' });
  }
});

module.exports = router;
