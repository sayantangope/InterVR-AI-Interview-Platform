import { trusted } from "mongoose";
import { InterviewSession, type ReportStep, type SessionStatus } from "@/models";

export type { ReportStep, SessionStatus };
import { assertUserId, toObjectId } from "@/lib/ids";

export interface GradingInput {
  accuracy: number;
  depth: number;
  communication: number;
  confidence?: number;
  overall: number; // all scores 0-10, enforced by the model
  feedback: string;
  needsFollowup?: boolean;
  followupQuestion?: string;
  model?: string;
  promptVersion?: string;
  latencyMs?: number;
}

export interface CodeAnalysisInput {
  verdict?: "pass" | "partial" | "fail";
  timeComplexity?: string;
  spaceComplexity?: string;
  correctnessScore?: number;
  qualityScore?: number;
  testsPassed?: number;
  feedback?: string;
}

export interface AttemptInput {
  attempt: number;
  transcript?: string;
  code?: string;
  codeLanguage?: string;
  audioKey?: string;
  durationMs?: number;
  idempotencyKey: string;
  createdAt?: Date;
  grading?: GradingInput;
  codeAnalysis?: CodeAnalysisInput;
}

export interface NewQuestionInput {
  text: string;
  expectedOutline?: string;
  difficulty?: "easy" | "medium" | "hard";
  category?: "conceptual" | "practical" | "scenario" | "coding";
  isFollowup?: boolean;
  parentPosition?: number;
}

export interface NewSessionInput {
  topic: string;
  difficulty: string;
  duration: string;
  tone: string;
  interviewer: "male" | "female";
  jdText?: string;
}

/** The server always starts a session as 'pending' with no questions. `id` lets the caller reserve quota against it first. */
export function createSession(userId: string, input: NewSessionInput, id?: string) {
  return InterviewSession.create({
    ...(id ? { _id: toObjectId(id) } : {}),
    userId: assertUserId(userId),
    topic: input.topic,
    difficulty: input.difficulty,
    duration: input.duration,
    tone: input.tone,
    interviewer: input.interviewer,
    jdText: input.jdText,
    status: "pending",
    questions: [],
  });
}

export function getSession(userId: string, sessionId: string) {
  return InterviewSession.findOne({
    _id: toObjectId(sessionId),
    userId: assertUserId(userId),
  }).lean();
}

/** Statuses in which an interview is still open (not finished, failed or abandoned). */
const OPEN_STATUSES: SessionStatus[] = ["pending", "generating", "ready", "live"];

/** How many of the user's interviews are open and were touched since `touchedSince` (older ones count as abandoned). */
export function countOpenSessions(userId: string, touchedSince: Date): Promise<number> {
  return InterviewSession.countDocuments({
    userId: assertUserId(userId),
    status: trusted({ $in: OPEN_STATUSES }),
    updatedAt: trusted({ $gte: touchedSince }),
  });
}

export function listSessions(userId: string, limit = 50) {
  return InterviewSession.find({ userId: assertUserId(userId) })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
}

/**
 * Compare-and-set status change. Returns true only if the session was owned by
 * `userId` and currently in one of the `from` states (e.g. only 'pending' or
 * 'failed' may move to 'generating', P16).
 */
export async function transitionStatus(
  userId: string,
  sessionId: string,
  from: SessionStatus[],
  to: SessionStatus,
  extra: Record<string, unknown> = {},
): Promise<boolean> {
  const res = await InterviewSession.updateOne(
    { _id: toObjectId(sessionId), userId: assertUserId(userId), status: trusted({ $in: from }) },
    { $set: { status: to, ...extra } },
  );
  return res.modifiedCount === 1;
}

/** How long a session may sit in 'grading' before another request may take it over. */
export const STALE_GRADING_MS = 3 * 60_000;

/**
 * Atomically claim a session for report generation: sets 'grading' and
 * `completedAt` in one write, so the duration is always computed from a stored
 * end time (P6). Allowed from ready, live or report_failed, and from a
 * 'grading' session that has not been touched for `staleMs` (a request that
 * crashed or timed out). A fresh 'grading' session is refused, which is what
 * stops two requests generating two reports.
 */
export async function claimForReport(
  userId: string,
  sessionId: string,
  completedAt: Date,
  staleMs = STALE_GRADING_MS,
): Promise<boolean> {
  const staleBefore = new Date(Date.now() - staleMs);
  const res = await InterviewSession.updateOne(
    {
      _id: toObjectId(sessionId),
      userId: assertUserId(userId),
      $or: [
        { status: trusted({ $in: ["ready", "live", "report_failed"] }) },
        { status: "grading", updatedAt: trusted({ $lt: staleBefore }) },
      ],
    },
    { $set: { status: "grading", completedAt }, $unset: { reportStep: "" } },
  );
  return res.modifiedCount === 1;
}

export interface ReportDraft {
  overallScore: number;
  recommendation: "Strong Hire" | "Hire" | "Maybe" | "No Hire";
  summary: string;
  strengths: string[];
  areasToImprove: string[];
}

/** Records which pipeline step is running (shown to the candidate). Only while 'grading'. */
export async function setReportStep(userId: string, sessionId: string, step: ReportStep): Promise<boolean> {
  const res = await InterviewSession.updateOne(
    { _id: toObjectId(sessionId), userId: assertUserId(userId), status: "grading" },
    { $set: { reportStep: step } },
  );
  return res.modifiedCount === 1;
}

/** Stores the LLM's report on the session. Only while 'grading'; a second write is a no-op. */
export async function setReportDraft(userId: string, sessionId: string, draft: ReportDraft): Promise<boolean> {
  const res = await InterviewSession.updateOne(
    { _id: toObjectId(sessionId), userId: assertUserId(userId), status: "grading", reportDraft: trusted({ $exists: false }) },
    { $set: { reportDraft: draft } },
    { runValidators: true },
  );
  return res.modifiedCount === 1;
}

export async function clearReportDraft(userId: string, sessionId: string): Promise<void> {
  await InterviewSession.updateOne(
    { _id: toObjectId(sessionId), userId: assertUserId(userId) },
    { $unset: { reportDraft: "" } },
  );
}

/** Store generated questions; only valid while the session is 'generating'. */
export async function setQuestions(
  userId: string,
  sessionId: string,
  questions: NewQuestionInput[],
): Promise<boolean> {
  const res = await InterviewSession.updateOne(
    { _id: toObjectId(sessionId), userId: assertUserId(userId), status: "generating" },
    {
      $set: {
        questions: questions.map((q, i) => ({ ...q, position: i, attempts: [] })),
        status: "ready",
      },
    },
    { runValidators: true },
  );
  return res.modifiedCount === 1;
}

/**
 * Atomically append an attempt to one question (never read-modify-write the
 * whole array, P8). Idempotent: a repeated idempotencyKey is a no-op.
 * Returns true if the attempt was added.
 */
export async function addAttempt(
  sessionId: string,
  userId: string,
  position: number,
  attempt: AttemptInput,
): Promise<boolean> {
  const res = await InterviewSession.updateOne(
    {
      _id: toObjectId(sessionId),
      userId: assertUserId(userId),
      "questions.position": position,
      // trusted(): sanitizeFilter would otherwise treat our own $ne as a literal.
      "questions.attempts.idempotencyKey": trusted({ $ne: attempt.idempotencyKey }),
    },
    { $push: { "questions.$[q].attempts": attempt } },
    { arrayFilters: [{ "q.position": position }], runValidators: true },
  );
  return res.modifiedCount === 1;
}

/** Atomically set the grading on one attempt. */
export async function setGrading(
  sessionId: string,
  userId: string,
  position: number,
  attemptNo: number,
  grading: GradingInput,
): Promise<boolean> {
  const res = await InterviewSession.updateOne(
    { _id: toObjectId(sessionId), userId: assertUserId(userId) },
    { $set: { "questions.$[q].attempts.$[a].grading": grading } },
    {
      arrayFilters: [{ "q.position": position }, { "a.attempt": attemptNo }],
      runValidators: true,
    },
  );
  return res.modifiedCount === 1;
}

/** Atomically set the code analysis on one attempt. */
export async function setCodeAnalysis(
  sessionId: string,
  userId: string,
  position: number,
  attemptNo: number,
  analysis: CodeAnalysisInput,
): Promise<boolean> {
  const res = await InterviewSession.updateOne(
    { _id: toObjectId(sessionId), userId: assertUserId(userId) },
    { $set: { "questions.$[q].attempts.$[a].codeAnalysis": analysis } },
    {
      arrayFilters: [{ "q.position": position }, { "a.attempt": attemptNo }],
      runValidators: true,
    },
  );
  return res.modifiedCount === 1;
}

/** A session as loaded for its owner (lean document). */
export type SessionRecord = NonNullable<Awaited<ReturnType<typeof getSession>>>;

/** Removes every session a user owns (account deletion). */
export function deleteAllForUser(userId: string) {
  return InterviewSession.deleteMany({ userId: assertUserId(userId) });
}

/** Every session a user owns, oldest first (data export). */
export function findAllForUser(userId: string) {
  return InterviewSession.find({ userId: assertUserId(userId) }).sort({ createdAt: 1 }).lean();
}
