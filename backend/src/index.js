'use strict';

const express = require('express');
const cors = require('cors');
const { PORT, isAllowedOrigin, NODE_ENV } = require('./config');
const db = require('./db');
const authRoutes = require('./routes/auth');
const clinicRoutes = require('./routes/clinic');
const clinicalAiRoutes = require('./routes/clinical-ai');

async function main() {
  await db.initDb();

  if (NODE_ENV === 'production' && db.useMemory()) {
    console.error('[lavkare-api] FATAL: DATABASE_URL required in production (Cloud SQL Postgres)');
    process.exit(1);
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));
  app.use(
    cors({
      origin(origin, cb) {
        if (isAllowedOrigin(origin)) return cb(null, true);
        return cb(new Error('CORS blocked: ' + origin));
      },
      credentials: true,
    })
  );

  app.get('/healthz', (_req, res) => {
    res.json({ ok: true, store: db.useMemory() ? 'memory' : 'postgres', ts: Date.now() });
  });

  app.get('/', (_req, res) => {
    res.json({
      service: 'lavkare-api',
      docs: 'POST /api/auth/login then use Bearer JWT on /api/*',
      health: '/healthz',
    });
  });

  // Canonical API surface for Cloudflare → Cloud Run
  app.use('/api/auth', authRoutes);
  app.use('/api/clinic', clinicRoutes);
  app.use('/api', clinicRoutes);
  app.use('/api/clinical-ai', clinicalAiRoutes);

  // Backward-compatible /v1 aliases
  app.use('/v1/auth', authRoutes);
  app.use('/v1/clinic', clinicRoutes);
  app.use('/v1', clinicRoutes);
  app.use('/v1/clinical-ai', clinicalAiRoutes);

  app.use((err, _req, res, _next) => {
    if (err && String(err.message || '').startsWith('CORS blocked')) {
      return res.status(403).json({ error: err.message });
    }
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  });

  app.listen(PORT, () => {
    console.log(`[lavkare-api] listening on :${PORT} store=${db.useMemory() ? 'memory' : 'postgres'}`);
  });
}

main().catch((err) => {
  console.error('Fatal boot error', err);
  process.exit(1);
});
