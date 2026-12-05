'use strict';

/** Standalone migrate entry: `npm run migrate` (also runs automatically on API boot). */
const db = require('./db');

db.initDb()
  .then(() => {
    console.log('[lavkare-api] migrate complete store=' + (db.useMemory() ? 'memory' : 'postgres'));
    process.exit(0);
  })
  .catch((err) => {
    console.error('[lavkare-api] migrate failed', err);
    process.exit(1);
  });
