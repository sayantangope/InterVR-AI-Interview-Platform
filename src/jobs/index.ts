import "server-only";
import { randomUUID } from "node:crypto";
import { jobSchema, enqueue, type Job, type JobContext } from "@/lib/queue";
import { log, runWithRequestContext, bindSession } from "@/lib/logger";
import { runReportPipeline } from "./pipeline";

/** Runs one job. The inline scheduler and the Lambda entry point both call this. */
export async function runJob(input: Job, ctx: JobContext): Promise<void> {
  const job = jobSchema.parse(input);
  await runWithRequestContext(randomUUID(), async () => {
    bindSession(job.sessionId);
    log().info({ job: job.type, attempt: ctx.attempt }, "job started");
    try {
      switch (job.type) {
        case "interview.completed":
          await runReportPipeline(job);
      }
      log().info({ job: job.type }, "job finished");
    } catch (err) {
      log().error({ job: job.type, errorType: err instanceof Error ? err.name : "unknown" }, "job failed");
      throw err;
    }
  });
}

export const enqueueJob = (job: Job) => enqueue(job, async (j, c) => {
  try {
    await runJob(j, c);
  } catch {
    // already logged; an inline job has no retry
  }
});
