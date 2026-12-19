import "server-only";
import { buildReportPrompt } from "@/lib/ai/prompts/report";
import { getLLMProvider } from "@/lib/ai/providers";
import { RECOMMENDATIONS, reportSchema } from "@/lib/ai/schemas";
import { connectDb } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { sendEmail } from "@/lib/email";
import { reportReadyEmail } from "@/lib/email-templates";
import { badRequest, conflict, notFound } from "@/lib/errors";
import { InvalidIdError, toObjectId } from "@/lib/ids";
import { log } from "@/lib/logger";
import { recordLlmUsage } from "../billing/service";
import { computeTrust, summarizeIntegrity } from "../integrity/service";
import {
  changeStatus,
  claimSessionForReport,
  discardReportDraft,
  findSession,
  markReportStep,
  saveReportDraft,
  type SessionRecord,
} from "../interview-session/service";
import { getCandidateContext, getContactInfo } from "../profile-resume/service";
import { buildBreakdown } from "./breakdown";
import {
  claimEmail,
  createReportOnce,
  deleteAllForUser,
  findAllForUser,
  getReport,
  getReportBySession,
  listReportsForSessions,
  releaseEmailClaim,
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

export interface AggregateResult {
  /** True when there is nothing left to do (report exists, or the session is not grading). */
  done: boolean;
  questionsAnswered: number;
  /** Mean of accuracy, depth and communication over graded answers (0-10), or null. */
  averageScore: number | null;
  durationMinutes: number;
}

const SKIP: AggregateResult = { done: true, questionsAnswered: 0, averageScore: null, durationMinutes: 0 };

/** Pipeline step 1: counts the answers and works out duration and average score from stored data. */
export async function aggregateForReport(userId: string, sessionId: string): Promise<AggregateResult> {
  await connectDb();
  const session = await findSession(userId, sessionId);
  if (!session) {
    log().warn("report job: session not found");
    return SKIP;
  }
  if (await getReportBySession(userId, sessionId)) {
    await changeStatus(userId, sessionId, ["grading", "report_failed"], "completed");
    return SKIP;
  }
  if (session.status !== "grading") {
    log().warn({ status: session.status }, "report job skipped: session is not grading");
    return SKIP;
  }
  await markReportStep(userId, sessionId, "scoring"); // also restarts the stale-reclaim clock
  const breakdown = buildBreakdown(session.questions);
  const scores = breakdown.flatMap((b) => (b.score ? [(b.score.accuracy + b.score.depth + b.score.communication) / 3] : []));
  const completedAt = session.completedAt ?? new Date();
  const startedAt = session.startedAt ?? (session as { createdAt?: Date }).createdAt ?? completedAt;
  return {
    done: false,
    questionsAnswered: breakdown.length,
    averageScore: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10 : null,
    durationMinutes: Math.max(0, Math.round((completedAt.getTime() - new Date(startedAt).getTime()) / 60000)),
  };
}

/** Pipeline step 2: the trust score from the stored integrity events (never from the client). */
export async function computeTrustForReport(userId: string, sessionId: string): Promise<number> {
  await markReportStep(userId, sessionId, "integrity");
  return (await computeTrust(userId, sessionId)).trustScore;
}

/**
 * Pipeline step 3: the LLM writes the report. The result is parked on the
 * session ('reportDraft') so retrying a later step never calls the LLM again,
 * and so no report text travels through the Step Functions state.
 */
export async function writeReportDraft(userId: string, sessionId: string): Promise<void> {
  await connectDb();
  const session = await findSession(userId, sessionId);
  if (!session || session.status !== "grading") return;
  await markReportStep(userId, sessionId, "writing");
  if (session.reportDraft) return;

  const breakdown = buildBreakdown(session.questions);
  const candidate = await getCandidateContext(userId);
  const result = await getLLMProvider().generateObject({
    task: "report",
    schema: reportSchema,
    ...buildReportPrompt({ ctx: candidate, session, questions: breakdown }),
  });
  await recordLlmUsage(userId, "report", result, { sessionId });
  const data = result.object;
  await saveReportDraft(userId, sessionId, {
    overallScore: data.overall_score,
    recommendation: data.recommendation ?? recommendationFor(data.overall_score),
    summary: data.summary,
    strengths: data.strengths,
    areasToImprove: data.areas_to_improve,
  });
}

/** Pipeline step 4: saves the report (unique per session), completes the session, returns the report id. */
export async function saveReportFromDraft(
  userId: string,
  sessionId: string,
  input: { trustScore: number; durationMinutes: number; questionsAnswered: number },
): Promise<string> {
  await connectDb();
  const existing = await getReportBySession(userId, sessionId);
  if (existing) {
    await changeStatus(userId, sessionId, ["grading", "report_failed"], "completed");
    return String(existing._id);
  }
  const session = await findSession(userId, sessionId);
  if (!session) throw notFound("Session not found.");
  if (session.status !== "grading") throw conflict("This interview is not waiting for a report.");
  await markReportStep(userId, sessionId, "saving");
  const draft = session.reportDraft;
  if (!draft) throw new Error("report draft missing"); // retried: the previous step should have stored it

  const report = await createReportOnce(userId, sessionId, {
    overallScore: draft.overallScore,
    recommendation: draft.recommendation,
    summary: draft.summary,
    strengths: draft.strengths,
    areasToImprove: draft.areasToImprove,
    trustScore: input.trustScore,
    integritySummary: await summarizeIntegrity(userId, sessionId),
    durationMinutes: input.durationMinutes,
    questionsAnswered: input.questionsAnswered,
  } as Parameters<typeof createReportOnce>[2]);

  // The report is saved: a failure below must never mark the session report_failed.
  await changeStatus(userId, sessionId, ["grading"], "completed").catch(() => {
    log().error("could not mark the session completed; a repeat request will");
  });
  await discardReportDraft(userId, sessionId).catch(() => {});
  return String(report!._id);
}

/** Pipeline step 5: "report ready" email, at most once per report. A failed send releases the claim. */
export async function sendReportReadyEmail(userId: string, sessionId: string, reportId: string): Promise<void> {
  await connectDb();
  const session = await findSession(userId, sessionId);
  if (!session) return;
  if (!(await claimEmail(userId, reportId))) return; // already sent (or being sent)
  try {
    const { email, firstName } = await getContactInfo(userId);
    if (!email) {
      log().info("no email address on the profile; skipping the report email");
      return;
    }
    const base = (getEnv().NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
    await sendEmail(reportReadyEmail({ to: email, firstName, topic: session.topic, reportUrl: `${base}/report/${reportId}` }));
  } catch (error) {
    await releaseEmailClaim(userId, reportId).catch(() => {});
    throw error;
  }
}

/** Pipeline failure branch: marks the session so the candidate can retry. Keeps any draft. */
export async function markReportFailed(userId: string, sessionId: string): Promise<void> {
  await connectDb();
  await changeStatus(userId, sessionId, ["grading"], "report_failed");
}

/** Where a session's report stands, for polling. */
export async function getReportStatus(userId: string, sessionId: string) {
  const session = await findSession(userId, sessionId);
  if (!session) throw notFound("Session not found.");
  const reportId = await getReportIdForSession(userId, sessionId);
  return { status: session.status, reportId, step: session.status === "grading" ? (session.reportStep ?? null) : null };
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

/** The user's reports, for the data export. */
export async function exportUserData(userId: string) {
  await connectDb();
  return (await findAllForUser(userId)).map((r) => ({
    id: String(r._id),
    sessionId: String(r.sessionId),
    createdAt: r.createdAt?.toISOString() ?? null,
    overallScore: r.overallScore,
    recommendation: r.recommendation,
    summary: r.summary,
    strengths: r.strengths ?? [],
    areasToImprove: r.areasToImprove ?? [],
    trustScore: r.trustScore ?? null,
    integritySummary: r.integritySummary ? JSON.parse(JSON.stringify(r.integritySummary)) : null,
    durationMinutes: r.durationMinutes ?? null,
    questionsAnswered: r.questionsAnswered ?? null,
  }));
}
