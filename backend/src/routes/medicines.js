'use strict';

const express = require('express');
const db = require('../db');
const { authRequired, requireRoles, requireApprovedDoctor } = require('../middleware/auth');
const { searchReference, checkScheduleX } = require('../medicineReference');
const { parseShorthand, localSmartInstructions } = require('../rxShorthand');

const router = express.Router();

router.get('/reference', authRequired, requireRoles('doctor'), (req, res) => {
  const q = String(req.query.q || req.query.query || '');
  res.json({ medicines: searchReference(q, Number(req.query.limit) || 20) });
});

router.get('/mine', authRequired, requireRoles('doctor'), async (req, res) => {
  try {
    const medicines = await db.listDoctorMedicines(req.user.id);
    res.json({ medicines });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to list medicines' });
  }
});

/** Typeahead: doctor inventory first, then reference list. */
router.get('/search', authRequired, requireRoles('doctor'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    const mine = await db.listDoctorMedicines(req.user.id);
    const qLower = q.toLowerCase();
    const mineHits = (q
      ? mine.filter((m) => `${m.brandName} ${m.genericName} ${m.strength}`.toLowerCase().includes(qLower))
      : mine
    ).slice(0, 10).map((m) => ({ ...m, source: 'inventory' }));
    const ref = searchReference(q, 12).map((m) => ({
      id: null,
      brandName: m.brand_name,
      genericName: m.generic_name,
      strength: m.strength,
      form: m.form,
      defaultDosage: m.default_dosage,
      defaultTiming: m.default_timing,
      defaultInstructions: m.default_instructions,
      usageCount: 0,
      source: 'reference',
    }));
    // Dedupe reference items already in inventory by brand+strength
    const keys = new Set(mineHits.map((m) => `${m.brandName}|${m.strength}`.toLowerCase()));
    const refHits = ref.filter((m) => !keys.has(`${m.brandName}|${m.strength}`.toLowerCase()));
    res.json({ medicines: [...mineHits, ...refHits].slice(0, 16) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Search failed' });
  }
});

router.post('/mine', authRequired, requireRoles('doctor'), requireApprovedDoctor, async (req, res) => {
  try {
    const guard = checkScheduleX(`${req.body?.brandName || ''} ${req.body?.genericName || ''}`);
    const medicine = await db.upsertDoctorMedicine(req.user.id, req.body || {});
    res.status(201).json({ medicine, scheduleX: guard });
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message || 'Failed to save medicine' });
  }
});

router.delete('/mine/:id', authRequired, requireRoles('doctor'), async (req, res) => {
  try {
    const ok = await db.deleteDoctorMedicine(req.user.id, req.params.id);
    if (!ok) return res.status(404).json({ error: 'Not found' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete medicine' });
  }
});

router.post('/mine/:id/use', authRequired, requireRoles('doctor'), async (req, res) => {
  try {
    const medicine = await db.bumpDoctorMedicineUsage(req.user.id, req.params.id);
    res.json({ medicine });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to bump usage' });
  }
});

router.post('/parse-shorthand', authRequired, requireRoles('doctor'), (req, res) => {
  const parsed = parseShorthand(req.body || {});
  const guard = checkScheduleX(`${req.body?.name || ''} ${req.body?.text || ''} ${parsed.human}`);
  res.json({ ...parsed, scheduleX: guard });
});

router.post('/check-schedule-x', authRequired, requireRoles('doctor'), (req, res) => {
  res.json(checkScheduleX(req.body?.text || req.body?.prescription || ''));
});

router.post('/smart-instructions', authRequired, requireRoles('doctor'), requireApprovedDoctor, async (req, res) => {
  try {
    // Deterministic clinical-rules fallback always works; Gemini optional via clinical-ai
    const result = localSmartInstructions(req.body || {});
    const draftText = (req.body?.meds || []).map((m) => `${m.name} ${m.generic || ''}`).join(' ');
    result.scheduleX = checkScheduleX(draftText);
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Smart instructions failed' });
  }
});

module.exports = router;
