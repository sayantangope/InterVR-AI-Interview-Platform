import "server-only";
import { buildQuestionsPrompt } from "@/lib/ai/prompts/questions";
import { getLLMProvider } from "@/lib/ai/providers";
import { questionSetSchema } from "@/lib/ai/schemas";
import { connectDb } from "@/lib/db";
import { conflict, notFound } from "@/lib/errors";
import { recordLlmUsage } from "../billing/service";
import { getCandidateContext } from "../profile-resume/service";
import {
  addAttempt,
  claimForReport,
  createSession as insertSession,
  deleteAllForUser,
  getSession,
  listSessions,
  setGrading,
  setQuestions,
  transitionStatus,
  type AttemptInput,
  type GradingInput,
  type NewQuestionInput,
  type SessionRecord,
  type SessionStatus,
} from "./repo";
import { questionCountFor, type CreateSessionInput } from "./schemas";
import { toClientSession, toClientSessionListItem } from "./serializers";

export type { AttemptInput, GradingInput, SessionRecord, SessionStatus };

/** Creates a session. The server sets status 'pending' and no questions (P15). */
export async function createSession(userId: string, input: CreateSessionInput): Promise<{ sessionId: string }> {
  await connectDb();
  const session = await insertSession(userId, {
    topic: input.topics.join(", "),
    difficulty: input.difficulty,
    duration: input.duration,
    tone: input.tone,
    interviewer: input.interviewer,
  });
  return { sessionId: String(session._id) };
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
