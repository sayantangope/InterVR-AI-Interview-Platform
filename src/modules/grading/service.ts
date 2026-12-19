import "server-only";
import { randomUUID } from "node:crypto";
import { buildCodeAnalysisPrompt } from "@/lib/ai/prompts/code-analysis";
import { buildGradePrompt, PROMPT_VERSION } from "@/lib/ai/prompts/grade";
import { getLLMProvider } from "@/lib/ai/providers";
import { applyGradingRules } from "@/lib/ai/rules";
import { codeAnalysisSchema, gradingSchema } from "@/lib/ai/schemas";
import { badRequest, providerStatus, rateLimited } from "@/lib/errors";
import { toStoredGrading } from "@/lib/interview/grading";
import { recordLlmUsage } from "../billing/service";
import {
  assertAcceptingAnswers,
  getQuestion,
  markLive,
  recordAttempt,
  recordGrading,
  type SessionRecord,
} from "../interview-session/service";
import { getCandidateContext } from "../profile-resume/service";
import type { CodeAnalysisRequest, TurnInput } from "./schemas";

interface CallOptions {
  /** Client-supplied `Idempotency-Key`: a repeated key never adds a second attempt. */
  idempotencyKey?: string | null;
  signal?: AbortSignal;
}

/**
 * Grades one spoken answer. The answer is saved BEFORE grading so a grading
 * failure never loses it; retrying the same ungraded answer reuses its attempt.
 */
export async function gradeTurn(userId: string, session: SessionRecord, input: TurnInput, options: CallOptions = {}) {
  const sessionId = String(session._id);
  assertAcceptingAnswers(session);
  const question = getQuestion(session, input.questionIndex);

  const attempts = question.attempts ?? [];
  let askedText = question.text;
  if (input.isFollowup) {
    const followup = [...attempts].reverse().find((a) => a.grading?.followupQuestion)?.grading?.followupQuestion;
    if (!followup) throw badRequest("There is no follow-up question to answer.");
    askedText = followup;
  }

  // A repeated Idempotency-Key is the same answer arriving again (e.g. after a timeout): reuse its
  // attempt, even if it was already graded. Otherwise retrying the same ungraded answer reuses the last one.
  const last = attempts[attempts.length - 1];
  const sameKey = options.idempotencyKey ? attempts.find((a) => a.idempotencyKey === options.idempotencyKey) : undefined;
  const isRetry = Boolean(sameKey) || Boolean(last && !last.grading && last.transcript === input.answer);
  const attemptNo = sameKey ? sameKey.attempt : isRetry ? last.attempt : attempts.length + 1;
  if (!isRetry) {
    await recordAttempt(userId, sessionId, input.questionIndex, {
      attempt: attemptNo,
      transcript: input.answer,
      idempotencyKey: options.idempotencyKey || randomUUID(),
    });
    await markLive(userId, sessionId);
  }

  const ctx = await getCandidateContext(userId);
  const built = buildGradePrompt({
    ctx,
    question: {
      text: askedText,
      expectedOutline: question.expectedOutline,
      difficulty: question.difficulty,
      category: question.category,
    },
    answer: input.answer,
  });

  let result;
  try {
    result = await getLLMProvider().generateObject({
      task: "grade",
      schema: gradingSchema,
      ...built,
      maxRetries: 0,
      signal: options.signal,
    });
  } catch (error) {
    if (providerStatus(error) === 429) {
      throw rateLimited(
        "The grading provider has reached its quota or rate limit. Your answer is retained; retry later or continue without feedback.",
      );
    }
    throw error;
  }

  await recordLlmUsage(userId, "grade", result, { sessionId });

  // Server-side rules on top of the schema: scores clamped to 0-10 and
  // answers under 15 words capped at 3 overall (PRD 6).
  const grading = applyGradingRules(result.object, input.answer);
  const stored = toStoredGrading(grading, {
    model: result.model,
    promptVersion: PROMPT_VERSION,
    latencyMs: result.latencyMs,
  });
  if (!(await recordGrading(userId, sessionId, input.questionIndex, attemptNo, stored))) {
    throw new Error("Could not save grading");
  }
  return grading;
}

/** Reviews submitted code. Each code submission is its own attempt (atomic push). */
export async function analyzeCode(
  userId: string,
  session: SessionRecord,
  input: CodeAnalysisRequest,
  options: CallOptions = {},
) {
  const sessionId = String(session._id);
  assertAcceptingAnswers(session);
  const question = getQuestion(session, input.questionIndex);

  const ctx = await getCandidateContext(userId);
  const analysisResult = await getLLMProvider().generateObject({
    task: "code_analysis",
    schema: codeAnalysisSchema,
    ...buildCodeAnalysisPrompt({ ctx, question, code: input.code, language: input.language }),
    signal: options.signal,
  });
  await recordLlmUsage(userId, "code_analysis", analysisResult, { sessionId });
  const analysis = analysisResult.object;

  await recordAttempt(userId, sessionId, input.questionIndex, {
    attempt: (question.attempts?.length ?? 0) + 1,
    transcript: "",
    code: input.code,
    codeLanguage: input.language,
    idempotencyKey: options.idempotencyKey || randomUUID(),
    codeAnalysis: {
      verdict: analysis.verdict,
      timeComplexity: analysis.time_complexity,
      spaceComplexity: analysis.space_complexity,
      correctnessScore: analysis.correctness_score,
      qualityScore: analysis.quality_score,
      feedback: analysis.overall_feedback,
    },
  });
  await markLive(userId, sessionId);
  return analysis;
}
