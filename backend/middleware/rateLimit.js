// Distributed-ready fixed-window rate limiter:
// Uses Upstash Redis REST pipeline when UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are configured,
// and falls back seamlessly to an in-memory map for single-instance/dev deployments.
let limiterSeq = 0;

async function checkUpstashWindow(redisUrl, redisToken, redisKey, windowMs) {
  const res = await fetch(`${redisUrl.replace(/\/+$/, "")}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${redisToken}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(1500),
    body: JSON.stringify([
      ["INCR", redisKey],
      ["PTTL", redisKey],
    ]),
  });
  if (!res.ok) throw new Error("Redis rate limit failed");
  const data = await res.json();
  const count = Number(data?.[0]?.result) || 1;
  let ttlMs = Number(data?.[1]?.result);
  if (!Number.isFinite(ttlMs) || ttlMs < 0) {
    await fetch(`${redisUrl.replace(/\/+$/, "")}/pexpire/${encodeURIComponent(redisKey)}/${windowMs}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${redisToken}` },
      signal: AbortSignal.timeout(1200),
    }).catch(() => {});
    ttlMs = windowMs;
  }
  return { count, resetAt: Date.now() + ttlMs };
}

export function rateLimit({
  windowMs,
  max,
  keyFn,
  prefix,
  message = "Too many requests. Please wait a moment and try again.",
}) {
  const hits = new Map();
  const scope = prefix || `rl${++limiterSeq}`;
  let lastPrune = Date.now();

  return async (req, res, next) => {
    const now = Date.now();
    const rawKey = String(keyFn ? keyFn(req) : req.user?.id || req.ip || "anon");
    const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
    const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

    if (redisUrl && redisToken) {
      try {
        const redisKey = `verity:${scope}:${rawKey}`;
        const { count, resetAt } = await checkUpstashWindow(redisUrl, redisToken, redisKey, windowMs);
        if (count > max) {
          const retrySec = Math.max(1, Math.ceil((resetAt - now) / 1000));
          res.setHeader("Retry-After", String(retrySec));
          return res.status(429).json({ error: message });
        }
        return next();
      } catch {
        // Degrade gracefully to local memory limiter if Upstash is temporarily unreachable
      }
    }

    if (now - lastPrune > windowMs) {
      for (const [k, entry] of hits) {
        if (entry.resetAt <= now) hits.delete(k);
      }
      lastPrune = now;
    }

    let entry = hits.get(rawKey);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(rawKey, entry);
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
