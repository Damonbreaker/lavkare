'use strict';

const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config');
const db = require('../db');

function authRequired(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'Missing bearer token' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.purpose === 'phone_verification') {
      return res.status(401).json({ error: 'Phone verification token cannot be used for authenticated API access' });
    }
    req.user = payload;
    return next();
  } catch (_) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function requireRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden for role' });
    }
    return next();
  };
}

/** Block clinical/Rx/AI for doctors until verification_status=approved. */
async function requireApprovedDoctor(req, res, next) {
  try {
    if (!req.user || req.user.role !== 'doctor') {
      return res.status(403).json({ error: 'Doctor role required' });
    }
    const user = await db.findUserById(req.user.id);
    if (!user) return res.status(401).json({ error: 'User not found' });
    if (user.verification_status !== 'approved') {
      return res.status(403).json({
        error: 'Doctor account pending NMC/registration verification',
        verificationStatus: user.verification_status || 'pending',
      });
    }
    req.doctor = db.publicUser(user);
    return next();
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Verification check failed' });
  }
}

function clientMeta(req) {
  return {
    ip: req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim() || req.socket?.remoteAddress || '',
    userAgent: req.headers['user-agent'] || '',
  };
}

module.exports = { authRequired, requireRoles, requireApprovedDoctor, clientMeta };
