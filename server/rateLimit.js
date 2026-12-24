const buckets = new Map();

function cleanup() {
  const now = Date.now();
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) buckets.delete(key);
  }
}

const cleanupTimer = setInterval(cleanup, 5 * 60_000);
cleanupTimer.unref?.();

/**
 * Small in-memory fixed-window limiter. For multi-instance production deployments,
 * replace with a shared store (e.g. Redis).
 */
export function rateLimit({ windowMs = 60_000, max = 60, keyPrefix = 'rl', message = 'Zu viele Anfragen. Bitte warte einen Moment.', keyFn = null } = {}) {
  return (req, res, next) => {
    const key = `${keyPrefix}:${keyFn ? keyFn(req) : req.ip || 'unknown'}`;
    const now = Date.now();
    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({ error: message, code: 'RATE_LIMITED', retryAfter });
    }
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    next();
  };
}
