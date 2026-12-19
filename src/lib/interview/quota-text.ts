/** What GET /api/v1/me/usage returns. `remaining` and `limit` are null on an unlimited plan. */
export interface Quota {
  limit: number | null;
  used: number;
  remaining: number | null;
  unlimited: boolean;
  resetsAt: string;
}

/** The line under the Start button, e.g. "2 of 3 interviews left this month · resets 1 Jan". */
export function quotaText(quota: Quota): string {
  if (quota.unlimited || quota.limit === null || quota.remaining === null) return "Unlimited interviews";
  const resets = new Date(quota.resetsAt).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
  const left = `${quota.remaining} of ${quota.limit} interviews left this month`;
  return quota.remaining === 0 ? `${left}. Your quota resets on ${resets}.` : `${left} · resets ${resets}`;
}

export const isOutOfQuota = (quota: Quota | null): boolean =>
  quota !== null && !quota.unlimited && quota.remaining === 0;
