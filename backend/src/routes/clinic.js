'use strict';

const express = require('express');
const db = require('../db');
const { authRequired, requireRoles } = require('../middleware/auth');

const router = express.Router();
router.use(authRequired);

router.get('/state', requireRoles('doctor', 'coordinator', 'patient'), async (req, res) => {
  try {
    const state = await db.getClinicState();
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

router.get('/appointments', requireRoles('doctor', 'coordinator', 'patient'), async (req, res) => {
  try {
    res.json({ appointments: await db.listAppointments() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to list appointments' });
  }
});

router.post('/appointments', requireRoles('doctor', 'coordinator'), async (req, res) => {
  try {
    const a = await db.upsertAppointment(req.body || {}, req.user);
    res.status(201).json(a);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create appointment' });
  }
});

router.patch('/appointments/:id', requireRoles('doctor', 'coordinator'), async (req, res) => {
  try {
    const a = await db.patchAppointment(req.params.id, req.body || {}, req.user);
    if (!a) return res.status(404).json({ error: 'Not found' });
    res.json(a);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to patch appointment' });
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

router.post('/prescriptions', requireRoles('doctor'), async (req, res) => {
  try {
    const rx = await db.savePrescription(req.body || {}, req.user);
    res.status(201).json(rx);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to save prescription' });
  }
});

module.exports = router;
