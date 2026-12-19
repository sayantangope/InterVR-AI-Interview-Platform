import "server-only";
import { buildReportPrompt } from "@/lib/ai/prompts/report";
import { getLLMProvider } from "@/lib/ai/providers";
import { RECOMMENDATIONS, reportSchema } from "@/lib/ai/schemas";
import { connectDb } from "@/lib/db";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { InvalidIdError, toObjectId } from "@/lib/ids";
import { log } from "@/lib/logger";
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

/**
 * Ends the interview and generates the report. One report per session: a
 * repeat call returns the existing report (P7). Scores, answers and the
 * integrity summary are all read from the database, never from the client (P18).
 */
export async function completeSession(userId: string, session: SessionRecord): Promise<{ reportId: string }> {
  const sessionId = String(session._id);
  await connectDb();

  const existing = await getReportBySession(userId, sessionId);
  if (existing) {
    await changeStatus(userId, sessionId, ["grading", "report_failed"], "completed");
    return { reportId: String(existing._id) };
  }

  const breakdown = buildBreakdown(session.questions);
  if (breakdown.length === 0) throw badRequest("No answers to generate report from");

  // Claim the session so two requests can't generate two reports. completedAt
  // is stored with the 'grading' status BEFORE the duration is computed (P6)
  // and kept on a retry. A session stuck in 'grading' is reclaimed once stale.
  const completedAt = session.completedAt ?? new Date();
  if (!(await claimSessionForReport(userId, sessionId, completedAt))) {
    throw conflict("Your report is already being generated. Please wait a moment.");
  }

  let report;
  try {
    const ctx = await getCandidateContext(userId);
    const { object: reportData } = await getLLMProvider().generateObject({
      schema: reportSchema,
      ...buildReportPrompt({ ctx, session, questions: breakdown }),
    });

    const startedAt = session.startedAt ?? (session as { createdAt?: Date }).createdAt ?? completedAt;
    const durationMinutes = Math.max(
      0,
      Math.round((completedAt.getTime() - new Date(startedAt).getTime()) / 60000),
    );

    report = await createReportOnce(userId, sessionId, {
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
    await changeStatus(userId, sessionId, ["grading"], "report_failed").catch(() => {});
    throw error;
  }

  // The report is saved: from here a failure must never mark the session
  // report_failed. A later call finds the report and completes the session.
  await changeStatus(userId, sessionId, ["grading"], "completed").catch(() => {
    log().error("could not mark the session completed; a repeat request will");
  });
  return { reportId: String(report!._id) };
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
