import type { InterviewSessionDoc, ReportDoc } from "@/models";
import { buildBreakdown } from "./breakdown";

type ReportLike = Omit<ReportDoc, "sessionId" | "userId"> & { _id: unknown };

/** Report in the snake_case shape the report page renders. Built server-side. */
export function toClientReport(report: ReportLike, session: Pick<InterviewSessionDoc, "questions">) {
  const i = report.integritySummary;
  return {
    id: String(report._id),
    overall_score: report.overallScore,
    recommendation: report.recommendation,
    summary: report.summary,
    strengths: report.strengths ?? [],
    areas_to_improve: report.areasToImprove ?? [],
    questions_answered: report.questionsAnswered ?? 0,
    duration_minutes: report.durationMinutes ?? 0,
    breakdown: buildBreakdown(session.questions),
    browser_anti_cheat: i
      ? {
          isFlagged: Boolean(i.flagged),
          tabSwitchCount: i.tabSwitches ?? 0,
          windowBlurCount: i.blurs ?? 0,
          pasteCount: i.pastes ?? 0,
        }
      : null,
  };
}
