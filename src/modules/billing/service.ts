import "server-only";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { connectDb } from "@/lib/db";
import { log } from "@/lib/logger";
import { estimateCostUsd, type PricedCall } from "./pricing";
import { asPlan, istMonthStart, PLAN_QUOTAS, quotaView, type Plan, type QuotaView } from "./quota";
import { countInterviewsSince, deleteUsage, findAllUsage, insertUsage, type UsageInput } from "./repo";

export { asPlan, type Plan, type QuotaView };

type LlmOperation = "grade" | "code_analysis" | "questions" | "report" | "resume_parse";

interface Context {
  sessionId?: string;
}

const warned = new Set<string>();

/** Metering must never fail or slow a request: errors are logged (no content) and swallowed. */
async function record(userId: string, call: PricedCall, row: Omit<UsageInput, "costUsd" | "provider" | "kind">) {
  try {
    const { costUsd, known } = estimateCostUsd(call);
    if (!known) {
      const key = `${call.kind}:${call.provider}`;
      if (!warned.has(key)) {
        warned.add(key);
        log().warn({ kind: call.kind, provider: call.provider }, "no price for provider, recording cost 0");
      }
    }
    await connectDb();
    await insertUsage(userId, { ...row, kind: call.kind, provider: call.provider, costUsd });
  } catch (error) {
    log().warn({ errorType: error instanceof Error ? error.name : typeof error }, "could not record usage");
  }
}

/** Records one successful LLM call (tokens in/out, latency, estimated cost). */
export function recordLlmUsage(
  userId: string,
  operation: LlmOperation,
  result: { provider: string; model: string; latencyMs: number; usage: { inputTokens?: number; outputTokens?: number } },
  context: Context = {},
) {
  const { inputTokens, outputTokens } = result.usage;
  return record(
    userId,
    { kind: "llm", provider: result.provider, model: result.model, inputTokens, outputTokens },
    {
      sessionId: context.sessionId,
      operation,
      model: result.model,
      unit: "tokens",
      units: (inputTokens ?? 0) + (outputTokens ?? 0),
      inputTokens,
      outputTokens,
      latencyMs: result.latencyMs,
    },
  );
}

/** Records a transcription, billed by audio length. */
export function recordSttUsage(
  userId: string,
  provider: string,
  audioSeconds: number,
  context: Context & { latencyMs?: number } = {},
) {
  return record(
    userId,
    { kind: "stt", provider, audioSeconds },
    { sessionId: context.sessionId, operation: "stt", unit: "audio_seconds", units: audioSeconds, latencyMs: context.latencyMs },
  );
}

/** Records speech synthesis, billed by characters. */
export function recordTtsUsage(userId: string, provider: string, characters: number, context: Context = {}) {
  return record(
    userId,
    { kind: "tts", provider, characters },
    { sessionId: context.sessionId, operation: "tts", unit: "characters", units: characters },
  );
}

/**
 * Counts an interview against this month's quota for `plan`. Inserts the
 * interview row first, then counts: if the user is over the limit the row is
 * removed again and a 429 is thrown. Two simultaneous requests can both be
 * refused in a rare race, but never more than the limit are admitted.
 * The row is written even when the quota is off or the plan is unlimited so
 * usage history is complete. Returns the row id for `releaseInterview`.
 */
export async function reserveInterview(userId: string, plan: Plan, sessionId: string): Promise<string> {
  await connectDb();
  const rowId = await insertUsage(userId, {
    kind: "interview",
    provider: "intervr",
    operation: "interview",
    unit: "interview",
    units: 1,
    costUsd: 0,
    sessionId,
  });
  const limit = PLAN_QUOTAS[plan];
  if (!getEnv().QUOTA_ENABLED || limit === null) return rowId;

  const now = new Date();
  let used: number;
  try {
    used = await countInterviewsSince(userId, istMonthStart(now));
  } catch (error) {
    await releaseInterview(userId, rowId);
    throw error;
  }
  if (used > limit) {
    await releaseInterview(userId, rowId);
    const view = quotaView(plan, limit, now);
    throw new AppError(
      429,
      "quota_exceeded",
      `You've used all ${limit} interviews for this month. Your quota resets on ${formatResetDate(view.resetsAt)}.`,
    );
  }
  return rowId;
}

/** Undoes a reservation (e.g. the session could not be created). Best effort. */
export async function releaseInterview(userId: string, rowId: string): Promise<void> {
  try {
    await deleteUsage(userId, rowId);
  } catch {
    log().warn("could not release interview reservation");
  }
}

/** This month's quota for the dashboard. */
export async function getQuota(userId: string, plan: Plan, now = new Date()): Promise<QuotaView> {
  await connectDb();
  return quotaView(plan, await countInterviewsSince(userId, istMonthStart(now)), now);
}

function formatResetDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
}

/** The user's metered usage (counts and estimated cost only, never text), for the data export. */
export async function exportUserData(userId: string) {
  await connectDb();
  return (await findAllUsage(userId)).map((u) => ({
    at: u.createdAt?.toISOString() ?? null,
    kind: u.kind,
    operation: u.operation ?? null,
    provider: u.provider,
    model: u.model ?? null,
    units: u.units,
    unit: u.unit ?? null,
    estimatedCostUsd: u.costUsd,
  }));
}
