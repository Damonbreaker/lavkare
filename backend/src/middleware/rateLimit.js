'use strict';

/** Simple in-memory sliding window rate limiter (per-instance; good enough for Cloud Run scale-to-few). */
function createRateLimiter({ windowMs = 60_000, max = 30, keyFn } = {}) {
  const hits = new Map();
  return function rateLimitMiddleware(req, res, next) {
    const key = (keyFn ? keyFn(req) : null)
      || req.ip
      || req.headers['x-forwarded-for']
      || req.socket?.remoteAddress
      || 'unknown';
    const now = Date.now();
    let entry = hits.get(key);
    if (!entry || now > entry.reset) {
      entry = { count: 0, reset: now + windowMs };
    }
    entry.count += 1;
    hits.set(key, entry);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    if (entry.count > max) {
      return res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
    }
    return next();
  };
}

module.exports = { createRateLimiter };
