import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getEnv } from "@/lib/env";
import { log } from "@/lib/logger";
import { applyRateLimit, type Limiter, type RateLimitBucket } from "./rate-limit.core";

/** PRD 6: per user 20 grades/min and 60 TTS requests/min. */
export const RATE_LIMITS: Record<RateLimitBucket, { requests: number; window: "1 m" | "1 h" }> = {
  grade: { requests: 20, window: "1 m" },
  tts: { requests: 60, window: "1 m" },
  /** Data export reads everything a user owns, so it is limited to 5 an hour. */
  export: { requests: 5, window: "1 h" },
  /** Sign-in, sign-up and reset requests, per client address and route (Cognito also locks out repeated bad passwords). */
  auth: { requests: 10, window: "1 m" },
};

let limiters: Partial<Record<RateLimitBucket, Limiter>> = {};

function limiterFor(bucket: RateLimitBucket): Limiter {
  const existing = limiters[bucket];
  if (existing) return existing;
  const { UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: token } = getEnv();
  const { requests, window } = RATE_LIMITS[bucket];
  const limiter = new Ratelimit({
    redis: new Redis({ url: url!, token: token! }),
    limiter: Ratelimit.slidingWindow(requests, window),
    prefix: "intervr:rl",
    timeout: 1000, // after 1 s the call resolves as allowed instead of hanging the request
  });
  return (limiters[bucket] = limiter);
}

/**
 * Per-user rate limit for a route. A no-op unless RATE_LIMIT_ENABLED=true.
 * Throws a 429 (with `Retry-After`) when the user is over the limit; fails
 * open if Upstash is unreachable.
 */
export function enforceRateLimit(bucket: RateLimitBucket, userId: string): Promise<void> {
  return applyRateLimit(bucket, userId, {
    enabled: getEnv().RATE_LIMIT_ENABLED,
    limiterFor,
    onLimiterError: (b) => log().warn({ bucket: b }, "rate limiter unavailable, allowing request"),
  });
}

/** Tests only. */
export function resetRateLimitersForTests(): void {
  limiters = {};
}
