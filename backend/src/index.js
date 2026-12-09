'use strict';

const express = require('express');
const cors = require('cors');
const {
  PORT,
  isAllowedOrigin,
  NODE_ENV,
  assertSecureJwt,
  CASHFREE_ENV,
  GOOGLE_MAPS_API_KEY,
  GOOGLE_PLACES_API_KEY,
  GEMINI_API_KEY,
  OPENAI_API_KEY,
} = require('./config');
const db = require('./db');
const authRoutes = require('./routes/auth');
const clinicRoutes = require('./routes/clinic');
const clinicalAiRoutes = require('./routes/clinical-ai');
const appointmentsRoutes = require('./routes/appointments');
const doctorsRoutes = require('./routes/doctors');
const pushRoutes = require('./routes/push');
const { router: paymentsRoutes, cashfreeWebhookHandler } = require('./routes/payments');
const payoutsRoutes = require('./routes/payouts');
const abdmRoutes = require('./routes/abdm');
const medicinesRoutes = require('./routes/medicines');
const push = require('./push');
const cashfree = require('./cashfree');

async function main() {
  assertSecureJwt();
  await db.initDb();
  push.initPush();

  if (NODE_ENV === 'production' && db.useMemory()) {
    console.error('[lavkare-api] FATAL: DATABASE_URL required in production (Cloud SQL Postgres)');
    process.exit(1);
  }

  const app = express();
  app.disable('x-powered-by');

  // Cashfree webhook needs raw body for HMAC (mount before json parser)
  app.post(
    ['/api/payments/cashfree/webhook', '/v1/payments/cashfree/webhook'],
    express.raw({ type: '*/*', limit: '2mb' }),
    cashfreeWebhookHandler
  );

  app.use(express.json({ limit: '8mb' }));
  app.use(
    cors({
      origin(origin, cb) {
        if (isAllowedOrigin(origin)) return cb(null, true);
        return cb(new Error('CORS blocked: ' + origin));
      },
      credentials: true,
    })
  );

  const healthPayload = () => ({
    ok: true,
    store: db.useMemory() ? 'memory' : 'postgres',
    cashfree: cashfree.cashfreeConfigured() ? CASHFREE_ENV : 'unconfigured',
    mapsConfigured: !!GOOGLE_MAPS_API_KEY,
    placesConfigured: !!GOOGLE_PLACES_API_KEY,
    letterheadAiConfigured: !!(GEMINI_API_KEY || OPENAI_API_KEY),
    ts: Date.now(),
  });
  app.get(['/healthz', '/api/health', '/readyz'], (_req, res) => {
    res.json(healthPayload());
  });
  app.get('/api/config/public', (_req, res) => {
    const { FRONTEND_ORIGIN, WHATSAPP_CLOUD_ENABLED, ABDM_ENV, GOOGLE_CLIENT_ID } = require('./config');
    const { isWhatsAppCloudReady } = require('./whatsapp');
    const { publicAbdmStatus } = require('./abdmClient');
    const { googleAuthConfigured } = require('./googleAuth');
    const abdm = publicAbdmStatus();
    res.json({
      // Maps browser key (if any) — NEVER expose GOOGLE_PLACES_API_KEY here
      googleMapsApiKey: GOOGLE_MAPS_API_KEY || '',
      mapsConfigured: !!GOOGLE_MAPS_API_KEY,
      placesAutoFillAvailable: !!GOOGLE_PLACES_API_KEY,
      letterheadAiAvailable: !!(GEMINI_API_KEY || OPENAI_API_KEY),
      googleSignInAvailable: googleAuthConfigured(),
      googleClientId: googleAuthConfigured() ? GOOGLE_CLIENT_ID : '',
      frontendOrigin: FRONTEND_ORIGIN,
      whatsappOtpEnabled: !!(WHATSAPP_CLOUD_ENABLED && isWhatsAppCloudReady()),
      whatsappCloudEnabled: !!WHATSAPP_CLOUD_ENABLED,
      abdmConfigured: !!abdm.configured,
      abdmEnv: ABDM_ENV,
      abdmSandbox: ABDM_ENV === 'sandbox',
    });
  });

  app.get('/', (_req, res) => {
    res.json({
      service: 'lavkare-api',
      docs: 'POST /api/auth/login then use Bearer JWT on /api/*',
      health: '/api/health',
      routes: [
        '/api/auth/login',
        '/api/auth/me',
        '/api/doctors',
        '/api/appointments',
        '/api/appointments/book',
        '/api/payments/cashfree/create-order',
        '/api/payments/cashfree/webhook',
        '/api/coordinator/payouts',
        '/api/clinical-ai',
        '/api/medicines/search',
        '/api/abdm/health',
      ],
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/abdm', abdmRoutes);
  app.use('/api/doctors', doctorsRoutes);
  app.use('/api/doctors', payoutsRoutes); // /me/earnings
  app.use('/api/appointments', appointmentsRoutes);
  app.use('/api/clinical-ai', clinicalAiRoutes);
  app.use('/api/medicines', medicinesRoutes);
  app.use('/api/push', pushRoutes);
  app.use('/api/clinic', clinicRoutes);
  app.use('/api/payments', paymentsRoutes);
  app.use('/api/coordinator', payoutsRoutes);
  // Legacy aliases (must stay after /api/push so authRequired does not block VAPID)
  app.use('/api', clinicRoutes);

  app.use('/v1/auth', authRoutes);
  app.use('/v1/doctors', doctorsRoutes);
  app.use('/v1/doctors', payoutsRoutes);
  app.use('/v1/appointments', appointmentsRoutes);
  app.use('/v1/clinical-ai', clinicalAiRoutes);
  app.use('/v1/medicines', medicinesRoutes);
  app.use('/v1/push', pushRoutes);
  app.use('/v1/clinic', clinicRoutes);
  app.use('/v1/payments', paymentsRoutes);
  app.use('/v1/coordinator', payoutsRoutes);
  app.use('/v1', clinicRoutes);

  app.use((err, _req, res, _next) => {
    if (err && String(err.message || '').startsWith('CORS blocked')) {
      return res.status(403).json({ error: err.message });
    }
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  });

  app.listen(PORT, () => {
    console.log(
      `[lavkare-api] listening on :${PORT} store=${db.useMemory() ? 'memory' : 'postgres'} env=${NODE_ENV} cashfree=${cashfree.cashfreeConfigured() ? CASHFREE_ENV : 'off'}`
    );
  });
}

main().catch((err) => {
  console.error('Fatal boot error', err);
  process.exit(1);
});
