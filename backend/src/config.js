'use strict';

const PORT = Number(process.env.PORT || 8080);
const JWT_SECRET = process.env.JWT_SECRET || 'lavkare-dev-secret-change-me';
const JWT_EXPIRES = process.env.JWT_EXPIRES || '7d';
const DATABASE_URL = process.env.DATABASE_URL || '';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const NODE_ENV = process.env.NODE_ENV || 'development';

const CORS_ORIGINS = (process.env.CORS_ORIGINS ||
  'https://lavkare.in,https://www.lavkare.in')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (CORS_ORIGINS.includes(origin)) return true;
  // Allow any localhost / 127.0.0.1 port for local Pages/dev preview
  try {
    const u = new URL(origin);
    if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return true;
  } catch (_) {}
  return false;
}

module.exports = {
  PORT,
  JWT_SECRET,
  JWT_EXPIRES,
  DATABASE_URL,
  GEMINI_API_KEY,
  CORS_ORIGINS,
  NODE_ENV,
  isAllowedOrigin,
};
