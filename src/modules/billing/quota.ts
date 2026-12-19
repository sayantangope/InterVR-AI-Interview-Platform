/** Interviews per calendar month, by plan. `null` = unlimited. Change here when billing (Phase 2) lands. */
export const PLAN_QUOTAS = { free: 3, pro: null } as const satisfies Record<string, number | null>;
export type Plan = keyof typeof PLAN_QUOTAS;

export function asPlan(value: unknown): Plan {
  return value === "pro" ? "pro" : "free";
}

// India has no daylight saving, so IST is a fixed UTC+5:30.
const IST_OFFSET_MS = 5.5 * 3_600_000;

/** The UTC instant of 00:00 on the 1st of `now`'s month, in Asia/Kolkata. */
export function istMonthStart(now: Date): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - IST_OFFSET_MS);
}

/** The UTC instant when the next IST month begins (when the quota resets). */
export function nextIstMonthStart(now: Date): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() + 1, 1) - IST_OFFSET_MS);
}

export interface QuotaView {
  plan: Plan;
  /** null = unlimited */
  limit: number | null;
  used: number;
  /** null = unlimited */
  remaining: number | null;
  unlimited: boolean;
  /** ISO time the count starts again. */
  resetsAt: string;
}

export function quotaView(plan: Plan, used: number, now: Date): QuotaView {
  const limit = PLAN_QUOTAS[plan];
  return {
    plan,
    limit,
    used,
    remaining: limit === null ? null : Math.max(0, limit - used),
    unlimited: limit === null,
    resetsAt: nextIstMonthStart(now).toISOString(),
  };
}
