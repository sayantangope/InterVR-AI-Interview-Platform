import "server-only";
import { buildReportPrompt } from "@/lib/ai/prompts/report";
import { getLLMProvider } from "@/lib/ai/providers";
import { RECOMMENDATIONS, reportSchema } from "@/lib/ai/schemas";
import { connectDb } from "@/lib/db";
import { badRequest, conflict, describeError, notFound } from "@/lib/errors";
import { InvalidIdError, toObjectId } from "@/lib/ids";
import { log } from "@/lib/logger";
import { recordLlmUsage } from "../billing/service";
import { summarizeIntegrity } from "../integrity/service";
import {
  changeStatus,
  claimSessionForReport,
  findSession,
  type SessionRecord,
} from "../interview-session/service";
import { getCandidateContext } from "../profile-resume/service";
import { buildBreakdown } from "./breakdown";
import {
  createReportOnce,
  deleteAllForUser,
  getReport,
  getReportBySession,
  listReportsForSessions,
} from "./repo";
import { toClientReport } from "./serializers";

function recommendationFor(score: number): (typeof RECOMMENDATIONS)[number] {
  return score >= 85 ? "Strong Hire" : score >= 70 ? "Hire" : score >= 50 ? "Maybe" : "No Hire";
}

export type ReportRequest =
  | { status: "completed"; reportId: string }
  | { status: "grading"; enqueue: boolean };

/**
 * Ends the interview and asks for a report (the route then queues the job).
 * One report per session: if it already exists it is returned (P7). The
 * session is claimed (status 'grading' + a stored completedAt, P6) so that two
 * requests queue only one job; a repeat while one is running gets enqueue: false.
 */
export async function requestReport(userId: string, session: SessionRecord): Promise<ReportRequest> {
  const sessionId = String(session._id);
  await connectDb();

  const existing = await getReportBySession(userId, sessionId);
  if (existing) {
    await changeStatus(userId, sessionId, ["grading", "report_failed"], "completed");
    return { status: "completed", reportId: String(existing._id) };
  }
  if (buildBreakdown(session.questions).length === 0) throw badRequest("No answers to generate report from");

  const claimed = await claimSessionForReport(userId, sessionId, session.completedAt ?? new Date());
  if (claimed) return { status: "grading", enqueue: true };

  // Not claimable: fine if a fresh job already holds it, an error otherwise.
  const current = await findSession(userId, sessionId);
  if (current?.status === "grading") return { status: "grading", enqueue: false };
  if (current?.status === "completed") {
    const reportId = await getReportIdForSession(userId, sessionId);
    if (reportId) return { status: "completed", reportId };
  }
  throw conflict("This interview can't generate a report right now.");
}

/** The report job. Safe to run twice: the report is unique per session. */
export async function generateReport(
  userId: string,
  sessionId: string,
  ctx: { attempt: number; maxAttempts: number },
): Promise<void> {
  await connectDb();
  const session = await findSession(userId, sessionId);
  if (!session) {
    log().warn("report job: session not found");
    return;
  }
  if (await getReportBySession(userId, sessionId)) {
    await changeStatus(userId, sessionId, ["grading", "report_failed"], "completed");
    return;
  }
  if (session.status !== "grading") {
    log().warn({ status: session.status }, "report job skipped: session is not grading");
    return;
  }
  // Restart the stale-reclaim clock from the start of this attempt.
  await changeStatus(userId, sessionId, ["grading"], "grading");

  const breakdown = buildBreakdown(session.questions);
  const completedAt = session.completedAt ?? new Date();
  try {
    const candidate = await getCandidateContext(userId);
    const reportResult = await getLLMProvider().generateObject({
      schema: reportSchema,
      ...buildReportPrompt({ ctx: candidate, session, questions: breakdown }),
    });
    await recordLlmUsage(userId, "report", reportResult, { sessionId });
    const reportData = reportResult.object;

    const startedAt = session.startedAt ?? (session as { createdAt?: Date }).createdAt ?? completedAt;
    const durationMinutes = Math.max(
      0,
      Math.round((completedAt.getTime() - new Date(startedAt).getTime()) / 60000),
    );

    await createReportOnce(userId, sessionId, {
      overallScore: reportData.overall_score,
      recommendation: reportData.recommendation ?? recommendationFor(reportData.overall_score),
      summary: reportData.summary,
      strengths: reportData.strengths,
      areasToImprove: reportData.areas_to_improve,
      integritySummary: await summarizeIntegrity(userId, sessionId),
      durationMinutes,
      questionsAnswered: breakdown.length,
    } as Parameters<typeof createReportOnce>[2]);
  } catch (error) {
    // A retryable failure with attempts left stays 'grading' so the queue redelivers it.
    if (!(describeError(error).retryable && ctx.attempt < ctx.maxAttempts)) {
      await changeStatus(userId, sessionId, ["grading"], "report_failed").catch(() => {});
    }
    throw error;
  }

  // The report is saved: a failure here must never mark the session report_failed.
  await changeStatus(userId, sessionId, ["grading"], "completed").catch(() => {
    log().error("could not mark the session completed; a repeat request will");
  });
}

/** Where a session's report stands, for polling. */
export async function getReportStatus(userId: string, sessionId: string) {
  const session = await findSession(userId, sessionId);
  if (!session) throw notFound("Session not found.");
  const reportId = await getReportIdForSession(userId, sessionId);
  return { status: session.status, reportId };
}

/** The report plus a little session context, for the report page. */
export async function getReportView(userId: string, reportId: string) {
  await connectDb();
  // Filtered by userId: someone else's report is indistinguishable from a missing one.
  let report;
  try {
    report = await getReport(userId, reportId);
  } catch (err) {
    if (!(err instanceof InvalidIdError)) throw err;
    report = null; // a bad id is just "not found"
  }
  const session = report ? await findSession(userId, String(report.sessionId)) : null;
  if (!report || !session) throw notFound("Report not found.");
  return {
    report: toClientReport(report, session),
    session: { topic: session.topic, difficulty: session.difficulty, duration: session.duration },
  };
}

export async function getReportIdForSession(userId: string, sessionId: string): Promise<string | null> {
  await connectDb();
  const report = await getReportBySession(userId, sessionId);
  return report ? String(report._id) : null;
}

/** Maps session id -> report (with its score) for the dashboard list. */
export async function reportsBySession(userId: string, sessionIds: string[]) {
  await connectDb();
  const reports = await listReportsForSessions(userId, sessionIds.map(toObjectId));
  return new Map(reports.map((r) => [String(r.sessionId), r]));
}

export async function deleteUserData(userId: string): Promise<void> {
  await deleteAllForUser(userId);
}
