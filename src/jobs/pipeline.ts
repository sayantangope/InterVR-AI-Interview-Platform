import "server-only";
import { log } from "@/lib/logger";
import {
  aggregateScores,
  computeTrustScore,
  generateReport,
  markReportFailed,
  RetryableJobError,
  saveReport,
  sendReportEmail,
  type StepState,
} from "./steps";

/** Retries after the first try, as in the state machine (MaxAttempts 3). */
export const STEP_RETRIES = 3;
export const STEP_BASE_DELAY_MS = 2000;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Same retry policy as the Step Functions state machine: 3 retries, waiting 2 s, 4 s, then 8 s. */
async function withRetries(fn: () => Promise<StepState>, sleep: (ms: number) => Promise<void>): Promise<StepState> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (!(error instanceof RetryableJobError) || attempt > STEP_RETRIES) throw error;
      await sleep(STEP_BASE_DELAY_MS * 2 ** (attempt - 1));
    }
  }
}

/**
 * The report pipeline run in-process (JOBS_MODE=inline): the same steps, retries
 * and failure branch as the AWS state machine in infra/lib/jobs-stack.ts.
 */
export async function runReportPipeline(
  start: { userId: string; sessionId: string },
  sleep: (ms: number) => Promise<void> = defaultSleep,
): Promise<void> {
  let state: StepState = { ...start };
  try {
    state = await withRetries(() => aggregateScores(state), sleep);
    if (state.done) return;
    state = await withRetries(() => computeTrustScore(state), sleep);
    state = await withRetries(() => generateReport(state), sleep);
    state = await withRetries(() => saveReport(state), sleep);
  } catch (error) {
    await withRetries(() => markReportFailed(state), sleep).catch(() => log().error("could not mark the report failed"));
    throw error;
  }
  // The report is saved; a failed email never fails the report.
  try {
    await withRetries(() => sendReportEmail(state), sleep);
  } catch {
    log().warn("report email failed; the report itself is saved");
  }
}
