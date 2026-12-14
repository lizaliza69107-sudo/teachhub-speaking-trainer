/** In-memory fixed-window limiter. One process only. */

const buckets = new Map();

export function clientKey(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '')
    .split(',')[0]
    .trim();
  return forwarded || req.socket?.remoteAddress || 'unknown';
}

export function hitRateLimit(key, { windowMs, max }) {
  const now = Date.now();
  const current = buckets.get(key);
  if (!current || now >= current.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  current.count += 1;
  return current.count > max;
}

export function rateLimit({ windowMs, max, prefix }) {
  return (req, res, next) => {
    const key = `${prefix}:${clientKey(req)}`;
    if (hitRateLimit(key, { windowMs, max })) {
      res.status(429).json({
        error: 'rate_limited',
        message: 'Too many requests. Try again later.',
      });
      return;
    }
    next();
  };
}

export function resetRateLimits() {
  buckets.clear();
}
