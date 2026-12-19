import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { describeError } from "@/lib/errors";
import { bindSession, log, runWithRequestContext } from "@/lib/logger";
import {
  aggregateForReport,
  computeTrustForReport,
  markReportFailed as failReport,
  saveReportFromDraft,
  sendReportReadyEmail,
  writeReportDraft,
} from "@/modules/reporting/service";

/**
 * The report pipeline's steps (PRD 3.1, 6). Each one is a pure state -> state
 * function: it reads what it needs from the database and returns the input plus
 * a few numbers or ids. The state is deliberately small and free of personal
 * data, because AWS Step Functions keeps every state's input and output in its
 * execution history. The inline runner (pipeline.ts) and the Lambdas call the same functions.
 */
export const stepStateSchema = z.object({
  userId: z.string().min(1).max(128),
  sessionId: z.string().regex(/^[a-f0-9]{24}$/),
  done: z.boolean().optional(),
  questionsAnswered: z.number().int().min(0).optional(),
  averageScore: z.number().nullable().optional(),
  durationMinutes: z.number().min(0).optional(),
  trustScore: z.number().min(0).max(100).optional(),
  reportId: z.string().optional(),
});
export type StepState = z.infer<typeof stepStateSchema>;

/** A failure that is worth trying again (the AI service was busy, a network blip). Step Functions retries on this name. */
export class RetryableJobError extends Error {
  constructor() {
    super("retryable job error");
    this.name = "RetryableJobError";
  }
}

/** A failure that retrying will not fix. The message is generic: Step Functions records it. */
export class JobStepError extends Error {
  constructor() {
    super("job step failed");
    this.name = "JobStepError";
  }
}

/** Maps any error to one of the two safe job errors (original messages can contain personal data). */
async function safely<T>(name: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    const info = describeError(error);
    log().error(
      { step: name, errorCode: info.code, errorType: error instanceof Error ? error.name : "unknown", retryable: info.retryable },
      "report step failed",
    );
    throw info.retryable ? new RetryableJobError() : new JobStepError();
  }
}

export async function aggregateScores(input: StepState): Promise<StepState> {
  const s = stepStateSchema.parse(input);
  const r = await safely("aggregateScores", () => aggregateForReport(s.userId, s.sessionId));
  return { ...s, done: r.done, questionsAnswered: r.questionsAnswered, averageScore: r.averageScore, durationMinutes: r.durationMinutes };
}

export async function computeTrustScore(input: StepState): Promise<StepState> {
  const s = stepStateSchema.parse(input);
  const trustScore = await safely("computeTrustScore", () => computeTrustForReport(s.userId, s.sessionId));
  return { ...s, trustScore };
}

export async function generateReport(input: StepState): Promise<StepState> {
  const s = stepStateSchema.parse(input);
  await safely("generateReport", () => writeReportDraft(s.userId, s.sessionId));
  return s;
}

export async function saveReport(input: StepState): Promise<StepState> {
  const s = stepStateSchema.parse(input);
  const reportId = await safely("saveReport", () =>
    saveReportFromDraft(s.userId, s.sessionId, {
      trustScore: s.trustScore ?? 100,
      durationMinutes: s.durationMinutes ?? 0,
      questionsAnswered: s.questionsAnswered ?? 0,
    }),
  );
  return { ...s, reportId };
}

export async function sendReportEmail(input: StepState): Promise<StepState> {
  const s = stepStateSchema.parse(input);
  if (!s.reportId) return s;
  const reportId = s.reportId;
  await safely("sendReportEmail", () => sendReportReadyEmail(s.userId, s.sessionId, reportId));
  return s;
}

export async function markReportFailed(input: StepState): Promise<StepState> {
  const s = stepStateSchema.parse(input);
  await safely("markReportFailed", () => failReport(s.userId, s.sessionId));
  return s;
}

/** For Lambda entry points: gives the step its own request id and session-tagged logs. */
export function inStepContext<T>(input: { sessionId?: unknown }, fn: () => Promise<T>): Promise<T> {
  return runWithRequestContext(randomUUID(), () => {
    if (typeof input.sessionId === "string") bindSession(input.sessionId);
    return fn();
  });
}
