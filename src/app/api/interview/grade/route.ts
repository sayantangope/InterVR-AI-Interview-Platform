import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { buildGradePrompt, PROMPT_VERSION } from "@/lib/ai/prompts/grade";
import { getLLMProvider } from "@/lib/ai/providers";
import { applyGradingRules } from "@/lib/ai/rules";
import { gradingSchema } from "@/lib/ai/schemas";
import { jsonError, requireSessionOwner, toErrorResponse } from "@/lib/auth/guards";
import { toStoredGrading } from "@/lib/interview/grading";
import { loadCandidateContext } from "@/modules/interview-session/context";
import {
  addAttempt,
  setGrading,
  transitionStatus,
} from "@/modules/interview-session/repo";

// The client says WHICH question it answered; the question text, rubric and
// candidate profile always come from the database (P5).
const bodySchema = z.strictObject({
  sessionId: z.string(),
  questionIndex: z.number().int().min(0).max(100),
  answer: z.string().trim().min(1).max(20_000),
  isFollowup: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = bodySchema.parse(await request.json().catch(() => null));
    const { userId, session } = await requireSessionOwner(body.sessionId);

    if (!["ready", "live"].includes(session.status)) {
      return jsonError(409, "This interview is not accepting answers.", "conflict");
    }
    const question = session.questions.find((q) => q.position === body.questionIndex);
    if (!question) return jsonError(404, "Question not found.", "not_found");

    const attempts = question.attempts ?? [];
    let askedText = question.text;
    if (body.isFollowup) {
      const followup = [...attempts].reverse().find((a) => a.grading?.followupQuestion)?.grading
        ?.followupQuestion;
      if (!followup) return jsonError(400, "There is no follow-up question to answer.");
      askedText = followup;
    }

    // Save the answer BEFORE grading so a grading failure never loses it.
    // Retrying the same ungraded answer reuses its attempt instead of adding another.
    const last = attempts[attempts.length - 1];
    const isRetry = Boolean(last && !last.grading && last.transcript === body.answer);
    const attemptNo = isRetry ? last.attempt : attempts.length + 1;
    if (!isRetry) {
      await addAttempt(body.sessionId, userId, body.questionIndex, {
        attempt: attemptNo,
        transcript: body.answer,
        idempotencyKey: request.headers.get("idempotency-key") || randomUUID(),
      });
      await transitionStatus(userId, body.sessionId, ["ready"], "live", { startedAt: new Date() });
    }

    const ctx = await loadCandidateContext(userId);
    const built = buildGradePrompt({
      ctx,
      question: {
        text: askedText,
        expectedOutline: question.expectedOutline,
        difficulty: question.difficulty,
        category: question.category,
      },
      answer: body.answer,
    });
    const result = await getLLMProvider().generateObject({
      schema: gradingSchema,
      ...built,
      maxRetries: 0,
      signal: request.signal,
      timeoutMs: 30_000,
    });
    // Server-side rules on top of the schema: scores clamped to 0-10 and
    // answers under 15 words capped at 3 overall (PRD 6).
    const grading = applyGradingRules(result.object, body.answer);

    const stored = toStoredGrading(grading, {
      model: result.model,
      promptVersion: PROMPT_VERSION,
      latencyMs: result.latencyMs,
    });
    if (!(await setGrading(body.sessionId, userId, body.questionIndex, attemptNo, stored))) {
      throw new Error("Could not save grading");
    }

    return NextResponse.json({ grading });
  } catch (error) {
    const status =
      error && typeof error === "object" && "statusCode" in error ? error.statusCode : undefined;
    if (status === 429) {
      return NextResponse.json(
        {
          error:
            "The grading provider has reached its quota or rate limit. Your answer is retained; retry later or continue without feedback.",
          code: "rate_limited",
        },
        { status: 429 },
      );
    }
    return toErrorResponse(error);
  }
}
