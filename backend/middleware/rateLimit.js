// Simple in-memory fixed-window rate limiter keyed by user ID, custom keyFn, or IP.
export function rateLimit({
  windowMs,
  max,
  keyFn,
  message = "Too many requests. Please wait a moment and try again.",
}) {
  const hits = new Map();
  let lastPrune = Date.now();

  return (req, res, next) => {
    const now = Date.now();
    if (now - lastPrune > windowMs) {
      for (const [k, entry] of hits) {
        if (entry.resetAt <= now) hits.delete(k);
      }
      lastPrune = now;
    }

    const key = String(keyFn ? keyFn(req) : req.user?.id || req.ip || "anon");
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > max) {
      const retrySec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retrySec));
      return res.status(429).json({ error: message });
    }

    next();
  };
}
