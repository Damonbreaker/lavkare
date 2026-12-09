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
const SUPPORT_WHATSAPP = String(process.env.SUPPORT_WHATSAPP || '919999999999').replace(/\D/g, '');
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'hello@lavkare.in';
const CASHFREE_APP_ID = process.env.CASHFREE_APP_ID || '';
const CASHFREE_SECRET_KEY = process.env.CASHFREE_SECRET_KEY || '';
const CASHFREE_ENV = (process.env.CASHFREE_ENV || 'PRODUCTION').toUpperCase();
const CASHFREE_API_VERSION = process.env.CASHFREE_API_VERSION || '2023-08-01';
const PLATFORM_FEE_PERCENT = Number(process.env.PLATFORM_FEE_PERCENT || 15);
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY || '';
/** Google Identity Services (Sign-In) — Web Client ID (public). No client secret required for ID tokens. */
const GOOGLE_CLIENT_ID = String(process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || '').trim();
/** Places API (New) — server-only; never send to frontend. Falls back to Maps key if Places key unset. */
const GOOGLE_PLACES_API_KEY = process.env.GOOGLE_PLACES_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '';
const PLACES_MAX_SEARCH_PER_MONTH = Number(process.env.PLACES_MAX_SEARCH_PER_MONTH || 4500);
const PLACES_MAX_DETAILS_PER_MONTH = Number(process.env.PLACES_MAX_DETAILS_PER_MONTH || 900);
const PLACES_MAX_PHOTOS_PER_MONTH = Number(process.env.PLACES_MAX_PHOTOS_PER_MONTH || 900);
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const NMC_VERIFY_API_URL = process.env.NMC_VERIFY_API_URL || '';
const NMC_VERIFY_API_KEY = process.env.NMC_VERIFY_API_KEY || '';
const ABDM_ENV = (process.env.ABDM_ENV || 'sandbox').trim().toLowerCase() || 'sandbox';
const ABDM_GATEWAY_URL = (process.env.ABDM_GATEWAY_URL || 'https://dev.abdm.gov.in/api/hiecm').replace(/\/$/, '');
const ABDM_ABHA_URL = (process.env.ABDM_ABHA_URL || 'https://abhasbx.abdm.gov.in/abha/api/v3').replace(/\/$/, '');
const ABDM_CM_ID = process.env.ABDM_CM_ID || 'sbx';
const ABDM_CLIENT_ID = process.env.ABDM_CLIENT_ID || '';
const ABDM_CLIENT_SECRET = process.env.ABDM_CLIENT_SECRET || '';
const ABDM_CALLBACK_URL = process.env.ABDM_CALLBACK_URL || 'https://lavkare.in/api/abdm';
const DIGILOCKER_CLIENT_ID = process.env.DIGILOCKER_CLIENT_ID || '';
const ABDM_CONFIGURED = !!(ABDM_CLIENT_ID && ABDM_CLIENT_SECRET);

const WHATSAPP_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
const WHATSAPP_ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN || '';
const WHATSAPP_GRAPH_VERSION = process.env.WHATSAPP_GRAPH_VERSION || 'v26.0';
const WHATSAPP_OTP_TEMPLATE_NAME = process.env.WHATSAPP_OTP_TEMPLATE_NAME || 'lavkare_otp_verification';
const WHATSAPP_OTP_TEMPLATE_LANG = process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en';
const WHATSAPP_CLOUD_ENABLED = (() => {
  const raw = String(process.env.WHATSAPP_CLOUD_ENABLED || '').trim().toLowerCase();
  if (raw === 'true' || raw === '1' || raw === 'yes') {
    return !!(WHATSAPP_PHONE_NUMBER_ID && WHATSAPP_ACCESS_TOKEN);
  }
  if (raw === 'false' || raw === '0' || raw === 'no') return false;
  // Default false if token missing; true only when both credentials present and not explicitly disabled
  return false;
})();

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
  SUPPORT_WHATSAPP,
  SUPPORT_EMAIL,
  CASHFREE_APP_ID,
  CASHFREE_SECRET_KEY,
  CASHFREE_ENV,
  CASHFREE_API_VERSION,
  PLATFORM_FEE_PERCENT,
  GOOGLE_MAPS_API_KEY,
  GOOGLE_CLIENT_ID,
  GOOGLE_PLACES_API_KEY,
  PLACES_MAX_SEARCH_PER_MONTH,
  PLACES_MAX_DETAILS_PER_MONTH,
  PLACES_MAX_PHOTOS_PER_MONTH,
  OPENAI_API_KEY,
  NMC_VERIFY_API_URL,
  NMC_VERIFY_API_KEY,
  ABDM_ENV,
  ABDM_GATEWAY_URL,
  ABDM_ABHA_URL,
  ABDM_CM_ID,
  ABDM_CLIENT_ID,
  ABDM_CLIENT_SECRET,
  ABDM_CALLBACK_URL,
  ABDM_CONFIGURED,
  DIGILOCKER_CLIENT_ID,
  WHATSAPP_CLOUD_ENABLED,
  WHATSAPP_GRAPH_VERSION,
  WHATSAPP_PHONE_NUMBER_ID,
  WHATSAPP_ACCESS_TOKEN,
  WHATSAPP_OTP_TEMPLATE_NAME,
  WHATSAPP_OTP_TEMPLATE_LANG,
  isAllowedOrigin,
  assertSecureJwt,
};
