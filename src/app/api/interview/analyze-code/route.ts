import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { buildCodeAnalysisPrompt } from "@/lib/ai/prompts/code-analysis";
import { getLLMProvider } from "@/lib/ai/providers";
import { codeAnalysisSchema } from "@/lib/ai/schemas";
import { jsonError, requireSessionOwner, toErrorResponse } from "@/lib/auth/guards";
import { loadCandidateContext } from "@/modules/interview-session/context";
import { addAttempt, transitionStatus } from "@/modules/interview-session/repo";

// Question text and rubric come from the database; the client sends only the code.
const bodySchema = z.strictObject({
    sessionId: z.string(),
    questionIndex: z.number().int().min(0).max(100),
    code: z.string().min(1).max(50_000),
    language: z.string().trim().min(1).max(50),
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

        const ctx = await loadCandidateContext(userId);
        const { language, code } = body;

        // ── AI Analysis ───────────────────────────────────────────────────────
        const { object: analysis } = await getLLMProvider().generateObject({
            schema: codeAnalysisSchema,
            ...buildCodeAnalysisPrompt({ ctx, question, code, language }),
        });

        // ── Persist: each code submission is its own attempt (atomic push) ────
        await addAttempt(body.sessionId, userId, body.questionIndex, {
            attempt: (question.attempts?.length ?? 0) + 1,
            transcript: "",
            code,
            codeLanguage: language,
            idempotencyKey: request.headers.get("idempotency-key") || randomUUID(),
            codeAnalysis: {
                verdict: analysis.verdict,
                timeComplexity: analysis.time_complexity,
                spaceComplexity: analysis.space_complexity,
                correctnessScore: analysis.correctness_score,
                qualityScore: analysis.quality_score,
                feedback: analysis.overall_feedback,
            },
        });
        await transitionStatus(userId, body.sessionId, ["ready"], "live", { startedAt: new Date() });

        return NextResponse.json({ analysis });
    } catch (error) {
        return toErrorResponse(error);
    }
}
