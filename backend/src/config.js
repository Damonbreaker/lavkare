'use strict';

const PORT = Number(process.env.PORT || 8080);
const DEV_JWT_DEFAULT = 'lavkare-dev-secret-change-me';
const JWT_SECRET = process.env.JWT_SECRET || DEV_JWT_DEFAULT;
const JWT_EXPIRES = process.env.JWT_EXPIRES || '7d';
const DATABASE_URL = process.env.DATABASE_URL || '';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const NODE_ENV = process.env.NODE_ENV || 'development';
const POLICY_VERSION = process.env.POLICY_VERSION || '2026-04-01';
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:jatinpratapsingh123@gmail.com';
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || 'https://lavkare.in';
const CASHFREE_APP_ID = process.env.CASHFREE_APP_ID || '';
const CASHFREE_SECRET_KEY = process.env.CASHFREE_SECRET_KEY || '';
const CASHFREE_ENV = (process.env.CASHFREE_ENV || 'PRODUCTION').toUpperCase();
const CASHFREE_API_VERSION = process.env.CASHFREE_API_VERSION || '2023-08-01';
const PLATFORM_FEE_PERCENT = Number(process.env.PLATFORM_FEE_PERCENT || 15);
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY || '';
const NMC_VERIFY_API_URL = process.env.NMC_VERIFY_API_URL || '';
const NMC_VERIFY_API_KEY = process.env.NMC_VERIFY_API_KEY || '';
const ABDM_CLIENT_ID = process.env.ABDM_CLIENT_ID || '';
const ABDM_CLIENT_SECRET = process.env.ABDM_CLIENT_SECRET || '';
const DIGILOCKER_CLIENT_ID = process.env.DIGILOCKER_CLIENT_ID || '';

const CORS_ORIGINS = (process.env.CORS_ORIGINS ||
  'https://lavkare.in,https://www.lavkare.in')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (CORS_ORIGINS.includes(origin)) return true;
  try {
    const u = new URL(origin);
    if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return true;
  } catch (_) {}
  return false;
}

/** Refuse production boot with missing/default JWT secret. */
function assertSecureJwt() {
  if (NODE_ENV !== 'production') return;
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === DEV_JWT_DEFAULT) {
    console.error('[lavkare-api] FATAL: JWT_SECRET must be set to a strong non-default value in production');
    process.exit(1);
  }
}

module.exports = {
  PORT,
  JWT_SECRET,
  JWT_EXPIRES,
  DEV_JWT_DEFAULT,
  DATABASE_URL,
  GEMINI_API_KEY,
  CORS_ORIGINS,
  NODE_ENV,
  POLICY_VERSION,
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY,
  VAPID_SUBJECT,
  FRONTEND_ORIGIN,
  CASHFREE_APP_ID,
  CASHFREE_SECRET_KEY,
  CASHFREE_ENV,
  CASHFREE_API_VERSION,
  PLATFORM_FEE_PERCENT,
  GOOGLE_MAPS_API_KEY,
  NMC_VERIFY_API_URL,
  NMC_VERIFY_API_KEY,
  ABDM_CLIENT_ID,
  ABDM_CLIENT_SECRET,
  DIGILOCKER_CLIENT_ID,
  isAllowedOrigin,
  assertSecureJwt,
};
