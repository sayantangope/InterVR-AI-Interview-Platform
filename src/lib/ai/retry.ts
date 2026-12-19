import "server-only";

export interface RetryOptions {
  /** Extra attempts after the first (PRD 6: at most 2). */
  retries: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  signal?: AbortSignal;
  /** Injected by tests. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  random?: () => number;
}

/**
 * A provider failure worth retrying and counting against the circuit breaker:
 * HTTP 5xx, 408 or 429, or a network failure the AI SDK marks retryable (no
 * status). 4xx client errors, unusable output and timeouts are not transient.
 */
export function isTransientProviderError(error: unknown): boolean {
  const e = error as { name?: unknown; statusCode?: unknown; isRetryable?: unknown } | null;
  if (typeof e?.statusCode === "number") return e.statusCode >= 500 || e.statusCode === 408 || e.statusCode === 429;
  return e?.name === "AI_APICallError" && e.isRetryable === true;
}

const defaultSleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });

/** Exponential backoff with "equal jitter": half fixed, half random, so retries don't synchronise. */
export function backoffDelay(attempt: number, baseMs: number, maxMs: number, random: () => number): number {
  const exp = Math.min(maxMs, baseMs * 2 ** attempt);
  return Math.round(exp / 2 + (random() * exp) / 2);
}

/**
 * Runs `fn`, retrying only errors with a retryable HTTP status. Anything else
 * (bad output, 4xx, a cancelled request) is thrown at once. Only wrap
 * idempotent calls.
 */
export async function withRetry<T>(fn: (attempt: number) => Promise<T>, opts: RetryOptions): Promise<T> {
  const { retries, baseDelayMs = 1000, maxDelayMs = 8000, signal, sleep = defaultSleep, random = Math.random } = opts;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (error) {
      if (attempt >= retries || signal?.aborted || !isTransientProviderError(error)) throw error;
      await sleep(backoffDelay(attempt, baseDelayMs, maxDelayMs, random), signal);
    }
  }
}
