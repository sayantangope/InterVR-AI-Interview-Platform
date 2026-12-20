import { rateLimited } from "@/lib/errors";

export type RateLimitBucket = "grade" | "tts" | "export" | "auth";

/** What the Upstash limiter answers (the subset we use). */
export interface LimitResult {
  success: boolean;
  /** Epoch ms when the window frees up. */
  reset: number;
}

export interface Limiter {
  limit(key: string): Promise<LimitResult>;
}

export interface RateLimitDeps {
  enabled: boolean;
  limiterFor: (bucket: RateLimitBucket) => Limiter;
  now?: () => number;
  /** Called when the limiter itself fails (we then let the request through). */
  onLimiterError?: (bucket: RateLimitBucket) => void;
}

const MESSAGES: Record<RateLimitBucket, string> = {
  grade: "You're answering too quickly. Please wait a moment before submitting again.",
  tts: "Too many voice requests. Please wait a moment and retry.",
  export: "You can download your data a few times an hour. Please try again later.",
  auth: "Too many attempts. Please wait a minute and try again.",
};

/**
 * Applies the per-user limit for `bucket`. Does nothing when limits are off.
 * Throws a 429 with `Retry-After` when the user is over the limit. If the
 * limiter service is down or slow we fail OPEN: an Upstash outage must not
 * take interviews down (the monthly quota still holds, it lives in MongoDB).
 */
export async function applyRateLimit(bucket: RateLimitBucket, userId: string, deps: RateLimitDeps): Promise<void> {
  if (!deps.enabled) return;
  let result: LimitResult;
  try {
    result = await deps.limiterFor(bucket).limit(`${bucket}:${userId}`);
  } catch {
    deps.onLimiterError?.(bucket);
    return;
  }
  if (result.success) return;
  const waitMs = Math.max(0, result.reset - (deps.now?.() ?? Date.now()));
  throw rateLimited(MESSAGES[bucket], Math.ceil(waitMs / 1000));
}
