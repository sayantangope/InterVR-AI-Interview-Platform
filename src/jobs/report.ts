import "server-only";
import type { Job, JobContext } from "@/lib/queue";
import { generateReport } from "@/modules/reporting/service";

export async function handleReportJob(job: Extract<Job, { type: "report.generate" }>, ctx: JobContext) {
  await generateReport(job.userId, job.sessionId, ctx);
}
