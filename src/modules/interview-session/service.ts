import "server-only";
import { buildQuestionsPrompt } from "@/lib/ai/prompts/questions";
import { getLLMProvider } from "@/lib/ai/providers";
import { questionSetSchema } from "@/lib/ai/schemas";
import { connectDb } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { AppError, conflict, notFound } from "@/lib/errors";
import { Types } from "mongoose";
import { recordLlmUsage, releaseInterview, reserveInterview } from "../billing/service";
import { requireCameraMicConsent } from "../consent/service";
import { getCandidateContext, getPlan } from "../profile-resume/service";
import {
  addAttempt,
  claimForReport,
  clearReportDraft,
  countOpenSessions,
  createSession as insertSession,
  deleteAllForUser,
  findAllForUser,
  getSession,
  listSessions,
  setGrading,
  setQuestions,
  setReportDraft,
  setReportStep,
  transitionStatus,
  type AttemptInput,
  type GradingInput,
  type NewQuestionInput,
  type ReportDraft,
  type ReportStep,
  type SessionRecord,
  type SessionStatus,
} from "./repo";
import { questionCountFor, type CreateSessionInput } from "./schemas";
import { toClientSession, toClientSessionListItem } from "./serializers";

export type { AttemptInput, GradingInput, ReportDraft, ReportStep, SessionRecord, SessionStatus };

/** PRD 6: at most this many open interviews per user (enforced with RATE_LIMIT_ENABLED). */
export const MAX_OPEN_SESSIONS = 3;
/** An open interview untouched for this long is treated as abandoned and stops counting. */
export const OPEN_SESSION_WINDOW_MS = 2 * 3_600_000;

/**
 * Creates a session. The server sets status 'pending' and no questions (P15).
 * Before inserting it checks the concurrent-session cap (RATE_LIMIT_ENABLED)
 * and counts the interview against this month's quota; both refuse with a 429.
 * Needs a current camera/microphone consent first (403 consent_required).
 */
export async function createSession(userId: string, input: CreateSessionInput): Promise<{ sessionId: string }> {
  await connectDb();
  await requireCameraMicConsent(userId);
  if (getEnv().RATE_LIMIT_ENABLED) {
    const open = await countOpenSessions(userId, new Date(Date.now() - OPEN_SESSION_WINDOW_MS));
    if (open >= MAX_OPEN_SESSIONS) {
      throw new AppError(
        429,
        "too_many_sessions",
        `You already have ${MAX_OPEN_SESSIONS} interviews in progress. Finish one, or wait for it to expire, before starting another.`,
        true,
      );
    }
  }

  const sessionId = String(new Types.ObjectId());
  const reservation = await reserveInterview(userId, await getPlan(userId), sessionId);
  try {
    await insertSession(
      userId,
      {
        topic: input.topics.join(", "),
        difficulty: input.difficulty,
        duration: input.duration,
        tone: input.tone,
        interviewer: input.interviewer,
        jdText: input.jdText,
      },
      sessionId,
    );
  } catch (error) {
    await releaseInterview(userId, reservation);
    throw error;
  }
  return { sessionId };
}

export async function listRecentSessions(userId: string, limit = 10) {
  await connectDb();
  return listSessions(userId, limit);
}

/** Rows for the dashboard; `reports` maps a session id to its report (see the reporting module). */
export function toSessionListItems(
  sessions: Awaited<ReturnType<typeof listRecentSessions>>,
  reports: Map<string, { _id: unknown; overallScore: number }>,
) {
  return sessions.map((s) => toClientSessionListItem(s, reports.get(String(s._id)) ?? null));
}

/** The session for the interview room: no rubrics or grades, only what the UI needs. */
export function toSessionView(session: SessionRecord, reportId: string | null) {
  return toClientSession(session, reportId);
}

export async function findSession(userId: string, sessionId: string) {
  await connectDb();
  return getSession(userId, sessionId);
}

/**
 * Generates the questions. Only 'pending' (or a previously 'failed') sessions
 * may generate; the atomic claim also stops two requests generating at once (P16).
 */
export async function generateQuestions(userId: string, session: SessionRecord): Promise<{ questionCount: number }> {
  const sessionId = String(session._id);
  const claimed = await transitionStatus(userId, sessionId, ["pending", "failed"], "generating");
  if (!claimed) throw conflict("Questions were already generated for this session.");

  try {
    const count = questionCountFor(session.duration);
    const ctx = await getCandidateContext(userId);
    const result = await getLLMProvider().generateObject({
      task: "questions",
      schema: questionSetSchema,
      ...buildQuestionsPrompt({ ctx, session, questionCount: count }),
    });
    await recordLlmUsage(userId, "questions", result, { sessionId });
    const { object } = result;
    const questions: NewQuestionInput[] = object.questions.slice(0, count).map((q) => ({
      text: q.question,
      expectedOutline: q.expected_answer_outline,
      difficulty: q.difficulty,
      category: q.category,
    }));
    if (!(await setQuestions(userId, sessionId, questions))) throw new Error("Could not save questions");
    return { questionCount: questions.length };
  } catch (error) {
    await transitionStatus(userId, sessionId, ["generating"], "failed").catch(() => {});
    throw error;
  }
}

/** 409 unless the interview is accepting answers ('ready' or 'live'). */
export function assertAcceptingAnswers(session: SessionRecord): void {
  if (!["ready", "live"].includes(session.status)) throw conflict("This interview is not accepting answers.");
}

/** One question of the session, by position. 404 if there is none. */
export function getQuestion(session: SessionRecord, position: number) {
  const question = session.questions.find((q) => q.position === position);
  if (!question) throw notFound("Question not found.");
  return question;
}

/** Appends an attempt atomically; a repeated idempotency key is a no-op (P8). */
export async function recordAttempt(userId: string, sessionId: string, position: number, attempt: AttemptInput) {
  return addAttempt(sessionId, userId, position, attempt);
}

export async function recordGrading(
  userId: string,
  sessionId: string,
  position: number,
  attemptNo: number,
  grading: GradingInput,
) {
  return setGrading(sessionId, userId, position, attemptNo, grading);
}

/** The first answer moves the session from 'ready' to 'live'. */
export async function markLive(userId: string, sessionId: string) {
  return transitionStatus(userId, sessionId, ["ready"], "live", { startedAt: new Date() });
}

/** Compare-and-set status change (true only if the session was in one of the `from` states). */
export async function changeStatus(userId: string, sessionId: string, from: SessionStatus[], to: SessionStatus) {
  return transitionStatus(userId, sessionId, from, to);
}

/** Claims the session for report generation: sets 'grading' and the end time in one write (P6). */
export async function claimSessionForReport(userId: string, sessionId: string, completedAt: Date) {
  return claimForReport(userId, sessionId, completedAt);
}

export async function deleteUserData(userId: string): Promise<void> {
  await deleteAllForUser(userId);
}

/** Progress marker for the report pipeline. */
export async function markReportStep(userId: string, sessionId: string, step: ReportStep) {
  await connectDb();
  return setReportStep(userId, sessionId, step);
}

export async function saveReportDraft(userId: string, sessionId: string, draft: ReportDraft) {
  await connectDb();
  return setReportDraft(userId, sessionId, draft);
}

export async function discardReportDraft(userId: string, sessionId: string) {
  await connectDb();
  return clearReportDraft(userId, sessionId);
}

/**
 * The user's interviews with their questions, answers and grading, for the data
 * export. The hidden answer outline, storage keys and report-pipeline internals
 * are not part of it.
 */
export async function exportUserData(userId: string) {
  await connectDb();
  const sessions = await findAllForUser(userId);
  return sessions.map((s) => ({
    id: String(s._id),
    topic: s.topic,
    difficulty: s.difficulty,
    duration: s.duration,
    tone: s.tone,
    interviewer: s.interviewer,
    jobDescription: s.jdText ?? null,
    status: s.status,
    createdAt: s.createdAt?.toISOString() ?? null,
    startedAt: s.startedAt?.toISOString() ?? null,
    completedAt: s.completedAt?.toISOString() ?? null,
    questions: s.questions.map((q) => ({
      position: q.position,
      text: q.text,
      difficulty: q.difficulty ?? null,
      category: q.category ?? null,
      isFollowup: Boolean(q.isFollowup),
      attempts: q.attempts.map((a) => ({
        attempt: a.attempt,
        answer: a.transcript,
        code: a.code ?? null,
        codeLanguage: a.codeLanguage ?? null,
        durationMs: a.durationMs ?? null,
        answeredAt: a.createdAt?.toISOString() ?? null,
        grading: a.grading ? JSON.parse(JSON.stringify(a.grading)) : null,
        codeAnalysis: a.codeAnalysis ? JSON.parse(JSON.stringify(a.codeAnalysis)) : null,
      })),
    })),
  }));
}
