'use strict';

const express = require('express');
const cors = require('cors');
const { PORT, isAllowedOrigin, NODE_ENV, assertSecureJwt } = require('./config');
const db = require('./db');
const authRoutes = require('./routes/auth');
const clinicRoutes = require('./routes/clinic');
const clinicalAiRoutes = require('./routes/clinical-ai');
const appointmentsRoutes = require('./routes/appointments');
const doctorsRoutes = require('./routes/doctors');
const pushRoutes = require('./routes/push');
const push = require('./push');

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
  app.use(express.json({ limit: '4mb' }));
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
    ts: Date.now(),
  });
  // /api/health is the preferred probe (some corp proxies block bare /healthz)
  app.get(['/healthz', '/api/health', '/readyz'], (_req, res) => {
    res.json(healthPayload());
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
        '/api/clinical-ai',
      ],
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/doctors', doctorsRoutes);
  app.use('/api/appointments', appointmentsRoutes);
  app.use('/api/clinical-ai', clinicalAiRoutes);
  app.use('/api/push', pushRoutes);
  app.use('/api/clinic', clinicRoutes);
  // Legacy aliases (must stay after /api/push so authRequired does not block VAPID)
  app.use('/api', clinicRoutes);

  app.use('/v1/auth', authRoutes);
  app.use('/v1/doctors', doctorsRoutes);
  app.use('/v1/appointments', appointmentsRoutes);
  app.use('/v1/clinical-ai', clinicalAiRoutes);
  app.use('/v1/push', pushRoutes);
  app.use('/v1/clinic', clinicRoutes);
  app.use('/v1', clinicRoutes);

  app.use((err, _req, res, _next) => {
    if (err && String(err.message || '').startsWith('CORS blocked')) {
      return res.status(403).json({ error: err.message });
    }
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  });

  app.listen(PORT, () => {
    console.log(`[lavkare-api] listening on :${PORT} store=${db.useMemory() ? 'memory' : 'postgres'} env=${NODE_ENV}`);
  });
}

main().catch((err) => {
  console.error('Fatal boot error', err);
  process.exit(1);
});
