import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { buildReportPrompt } from "@/lib/ai/prompts/report";
import { getLLMProvider } from "@/lib/ai/providers";
import { RECOMMENDATIONS, reportSchema } from "@/lib/ai/schemas";
import { jsonError, requireSessionOwner, toErrorResponse } from "@/lib/auth/guards";
import { loadCandidateContext } from "@/modules/interview-session/context";
import { transitionStatus } from "@/modules/interview-session/repo";
import { summarize } from "@/modules/integrity/repo";
import { buildBreakdown } from "@/modules/reporting/breakdown";
import { createReportOnce, getReportBySession } from "@/modules/reporting/repo";

// Only the session id is accepted: scores, answers and the integrity summary
// are all read from the database (P18).
const bodySchema = z.object({ sessionId: z.string() });

function recommendationFor(score: number): (typeof RECOMMENDATIONS)[number] {
  return score >= 85 ? "Strong Hire" : score >= 70 ? "Hire" : score >= 50 ? "Maybe" : "No Hire";
}

export async function POST(request: NextRequest) {
  let claimed: { userId: string; sessionId: string } | undefined;
  try {
    const { sessionId } = bodySchema.parse(await request.json().catch(() => null));
    const { userId, session } = await requireSessionOwner(sessionId);

    // One report per session: a repeat call returns the existing report (P7).
    const existing = await getReportBySession(userId, sessionId);
    if (existing) {
      await transitionStatus(userId, sessionId, ["grading"], "completed");
      return NextResponse.json({ reportId: String(existing._id) });
    }

    const breakdown = buildBreakdown(session.questions);
    if (breakdown.length === 0) {
      return jsonError(400, "No answers to generate report from");
    }

    // Claim the session so two requests can't generate two reports. completedAt
    // is set BEFORE the duration is computed (P6) and kept on a retry.
    const completedAt = session.completedAt ?? new Date();
    const ok = await transitionStatus(userId, sessionId, ["ready", "live", "report_failed"], "grading", {
      completedAt,
    });
    if (!ok) {
      return jsonError(409, "Your report is already being generated. Please wait a moment.", "conflict");
    }
    claimed = { userId, sessionId };

    const ctx = await loadCandidateContext(userId);
    const { object: reportData } = await getLLMProvider().generateObject({
      schema: reportSchema,
      ...buildReportPrompt({ ctx, session, questions: breakdown }),
    });

    const startedAt = session.startedAt ?? (session as { createdAt?: Date }).createdAt ?? completedAt;
    const durationMinutes = Math.max(
      0,
      Math.round((completedAt.getTime() - new Date(startedAt).getTime()) / 60000),
    );

    const report = await createReportOnce(userId, sessionId, {
      overallScore: reportData.overall_score,
      recommendation: reportData.recommendation ?? recommendationFor(reportData.overall_score),
      summary: reportData.summary,
      strengths: reportData.strengths,
      areasToImprove: reportData.areas_to_improve,
      integritySummary: await summarize(userId, sessionId),
      durationMinutes,
      questionsAnswered: breakdown.length,
    } as Parameters<typeof createReportOnce>[2]);

    await transitionStatus(userId, sessionId, ["grading"], "completed");
    return NextResponse.json({ reportId: String(report!._id) });
  } catch (error) {
    if (claimed) {
      await transitionStatus(claimed.userId, claimed.sessionId, ["grading"], "report_failed").catch(
        () => {},
      );
    }
    return toErrorResponse(error);
  }
}
