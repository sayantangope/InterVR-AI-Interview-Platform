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

/** Server errors and the "try again" statuses the AI SDK also retried: 5xx, 408, 429. */
export function isRetryableStatus(error: unknown): boolean {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === "number" && (status >= 500 || status === 408 || status === 429);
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
      if (attempt >= retries || signal?.aborted || !isRetryableStatus(error)) throw error;
      await sleep(backoffDelay(attempt, baseDelayMs, maxDelayMs, random), signal);
    }
  }
}
