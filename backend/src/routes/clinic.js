'use strict';

const express = require('express');
const db = require('../db');
const { authRequired, requireRoles, requireApprovedDoctor } = require('../middleware/auth');

const router = express.Router();
router.use(authRequired);

router.get('/state', requireRoles('doctor', 'coordinator', 'patient'), async (req, res) => {
  try {
    const state = await db.getClinicState(req.user.role);
    res.json(state);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load clinic state' });
  }
});

router.put('/state', requireRoles('doctor', 'coordinator'), async (req, res) => {
  try {
    const state = await db.putClinicState(req.body || {}, req.user);
    res.json(state);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save clinic state' });
  }
});

router.get('/booking-requests', requireRoles('doctor', 'coordinator'), async (req, res) => {
  try {
    res.json({ requests: await db.listBookingRequests() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to list booking requests' });
  }
});

router.post('/booking-requests', requireRoles('coordinator', 'patient'), async (req, res) => {
  try {
    const r = await db.upsertBookingRequest(req.body || {}, req.user);
    res.status(201).json(r);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create booking request' });
  }
});

router.patch('/booking-requests/:id', requireRoles('coordinator'), async (req, res) => {
  try {
    const r = await db.patchBookingRequest(req.params.id, req.body || {}, req.user);
    if (!r) return res.status(404).json({ error: 'Not found' });
    res.json(r);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to patch booking request' });
  }
});

router.post('/prescriptions', requireRoles('doctor'), requireApprovedDoctor, async (req, res) => {
  try {
    const rx = await db.savePrescription(req.body || {}, req.user);
    res.status(201).json(rx);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save prescription' });
  }
});

router.get('/prescriptions/:apptId', requireRoles('patient', 'doctor', 'coordinator'), async (req, res) => {
  try {
    const raw = await db.getAppointmentRaw(req.params.apptId);
    if (!raw) return res.status(404).json({ error: 'Appointment not found' });
    if (req.user.role === 'patient' && (raw.patient_user_id || raw.patientUserId) !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (req.user.role === 'doctor' && (raw.doctor_user_id || raw.doctorUserId) !== req.user.id) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const prescription = await db.getLatestPrescriptionForAppointment(req.params.apptId);
    res.json({ prescription });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to load prescription' });
  }
});

module.exports = router;
