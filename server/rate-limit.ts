import { setInterval as nodeSetInterval } from 'node:timers';
import type { NextFunction, Request, Response } from 'express';

export interface RateLimitConfig {
  /** When false the middleware is a no-op (default — opt-in via RATE_LIMIT_ENABLED). */
  enabled: boolean;
  /** Maximum requests per window per client. */
  max: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Minimal in-memory per-IP rate limiter. Enabled through configuration (the
 * `RATE_LIMIT_ENABLED` toggle); buckets are swept periodically so the map
 * cannot grow without bound.
 */
export function rateLimit(config: RateLimitConfig) {
  const buckets = new Map<string, Bucket>();

  if (config.enabled) {
    const timer = nodeSetInterval(() => {
      const now = Date.now();
      for (const [key, b] of buckets) {
        if (b.resetAt <= now) buckets.delete(key);
      }
    }, Math.max(1_000, config.windowMs));
    timer.unref();
  }

  return (req: Request, res: Response, next: NextFunction) => {
    if (!config.enabled) return next();
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + config.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (bucket.count > config.max) {
      res.status(429).json({ error: 'Too many requests. Slow down and try again later.' });
      return;
    }
    next();
  };
}

/** Builds the rate-limit configuration from environment variables. */
export function rateLimitFromEnv(env: NodeJS.ProcessEnv = process.env): RateLimitConfig {
  const enabledRaw = env.RATE_LIMIT_ENABLED;
  const maxRaw = env.RATE_LIMIT_MAX;
  const windowRaw = env.RATE_LIMIT_WINDOW_MS;
  return {
    enabled: enabledRaw === '1' || enabledRaw?.toLowerCase() === 'true',
    max: maxRaw !== undefined && Number.isFinite(Number(maxRaw)) && Number(maxRaw) > 0 ? Number(maxRaw) : 300,
    windowMs:
      windowRaw !== undefined && Number.isFinite(Number(windowRaw)) && Number(windowRaw) > 0
        ? Number(windowRaw)
        : 60_000,
  };
}
