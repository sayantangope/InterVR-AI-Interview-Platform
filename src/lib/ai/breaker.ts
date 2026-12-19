import "server-only";

export interface BreakerOptions {
  /** Failures within `windowMs` that open the breaker (PRD 6: 5 in 30 s). */
  threshold?: number;
  windowMs?: number;
  /** How long it stays open before letting one probe call through. */
  cooldownMs?: number;
  now?: () => number;
}

type State = "closed" | "open" | "half-open";

/**
 * Circuit breaker for one provider. Closed: calls go through and failures are
 * counted. Open: calls are refused so a struggling provider isn't hammered and
 * users fail fast. After the cooldown one probe is allowed (half-open): success
 * closes the breaker, failure re-opens it.
 *
 * In-memory and per server instance, so on serverless each instance learns
 * for itself; that is deliberate (no shared state to fail).
 */
export class CircuitBreaker {
  private failures: number[] = [];
  private openedAt: number | null = null;
  private probing = false;
  private readonly threshold: number;
  private readonly windowMs: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;

  constructor(opts: BreakerOptions = {}) {
    this.threshold = opts.threshold ?? 5;
    this.windowMs = opts.windowMs ?? 30_000;
    this.cooldownMs = opts.cooldownMs ?? 30_000;
    this.now = opts.now ?? Date.now;
  }

  get state(): State {
    if (this.openedAt === null) return "closed";
    return this.now() - this.openedAt >= this.cooldownMs ? "half-open" : "open";
  }

  /** True if a call may go through. In half-open only the first caller probes. */
  canRequest(): boolean {
    const state = this.state;
    if (state === "closed") return true;
    if (state === "open" || this.probing) return false;
    this.probing = true;
    return true;
  }

  onSuccess(): void {
    this.failures = [];
    this.openedAt = null;
    this.probing = false;
  }

  onFailure(): void {
    const now = this.now();
    if (this.openedAt !== null) {
      // The half-open probe failed: stay open for another cooldown.
      this.openedAt = now;
      this.probing = false;
      return;
    }
    this.failures = [...this.failures.filter((t) => now - t < this.windowMs), now];
    if (this.failures.length >= this.threshold) this.openedAt = now;
  }

  /** A call ended without a provider verdict (e.g. the caller cancelled): free the probe slot. */
  onNeutral(): void {
    this.probing = false;
  }
}
