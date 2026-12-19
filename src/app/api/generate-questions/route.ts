import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getLLMProvider } from "@/lib/ai/providers";
import { buildQuestionsPrompt } from "@/lib/ai/prompts/questions";
import { questionSetSchema } from "@/lib/ai/schemas";
import { jsonError, requireSessionOwner, toErrorResponse } from "@/lib/auth/guards";
import {
  setQuestions,
  transitionStatus,
  type NewQuestionInput,
} from "@/modules/interview-session/repo";
import { loadCandidateContext } from "@/modules/interview-session/context";
import { questionCountFor } from "@/modules/interview-session/schemas";

const bodySchema = z.strictObject({ sessionId: z.string() });

async function generateQuestions(
  built: { system: string; prompt: string },
  count: number,
): Promise<NewQuestionInput[]> {
  const { object } = await getLLMProvider().generateObject({ schema: questionSetSchema, ...built });
  return object.questions.slice(0, count).map((q) => ({
    text: q.question,
    expectedOutline: q.expected_answer_outline,
    difficulty: q.difficulty,
    category: q.category,
  }));
}

export async function POST(request: NextRequest) {
  try {
    const { sessionId } = bodySchema.parse(await request.json().catch(() => null));
    const { userId, session } = await requireSessionOwner(sessionId);

    // Only 'pending' (or a previously 'failed') sessions may generate; this
    // atomic claim also stops two requests generating at once (P16).
    const claimed = await transitionStatus(userId, sessionId, ["pending", "failed"], "generating");
    if (!claimed) {
      return jsonError(409, "Questions were already generated for this session.", "conflict");
    }

    try {
      const questionCount = questionCountFor(session.duration);
      const userContext = await loadCandidateContext(userId);
      const questions = await generateQuestions(
        buildQuestionsPrompt({ ctx: userContext, session, questionCount }),
        questionCount,
      );
      if (!(await setQuestions(userId, sessionId, questions))) {
        throw new Error("Could not save questions");
      }
      return NextResponse.json({
        success: true,
        sessionId,
        questionCount: questions.length,
        source: "gemini",
      });
    } catch (error) {
      await transitionStatus(userId, sessionId, ["generating"], "failed").catch(() => {});
      throw error;
    }
  } catch (error) {
    return toErrorResponse(error);
  }
}
