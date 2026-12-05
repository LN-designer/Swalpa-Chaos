'use strict';
/** Small in-memory sliding-window rate limiter, keyed by client IP. Enough for one server instance. */
function createLimiter({ windowMs, max, message = 'Too many attempts. Please wait a few minutes and try again.', now = () => Date.now() }) {
  const hits = new Map();
  const timer = setInterval(() => {
    const t = now();
    for (const [k, arr] of hits) { const keep = arr.filter((x) => t - x < windowMs); if (keep.length) hits.set(k, keep); else hits.delete(k); }
  }, Math.max(30000, windowMs)).unref();
  const mw = (req, res, next) => {
    const key = req.ip || 'unknown', t = now();
    const arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
    if (arr.length >= max) {
      res.set('Retry-After', String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ ok: false, error: message });
    }
    arr.push(t); hits.set(key, arr); next();
  };
  mw.reset = () => hits.clear();
  mw.stop = () => clearInterval(timer);
  return mw;
}
module.exports = { createLimiter };
