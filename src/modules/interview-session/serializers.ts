import type { InterviewSessionDoc } from "@/models";
import { resumeProgress } from "./progress";

type QuestionLike = Pick<InterviewSessionDoc["questions"][number], "position" | "text" | "category" | "difficulty"> &
  Partial<Pick<InterviewSessionDoc["questions"][number], "attempts">>;

type SessionLike = Pick<
  InterviewSessionDoc,
  "topic" | "difficulty" | "duration" | "tone" | "interviewer" | "status"
> & { _id: unknown; jdText?: string | null; questions: QuestionLike[] };

/**
 * Session for the interview room. Rubrics (expectedOutline), grades and other
 * answers are never sent: the server owns them. `progress` says where to
 * continue and `reportId` is set once the report exists (resume).
 */
export function toClientSession(session: SessionLike, reportId: string | null = null) {
  const { nextIndex, answeredCount, scoreSum } = resumeProgress(session.questions);
  return {
    id: String(session._id),
    topic: session.topic,
    difficulty: session.difficulty,
    duration: session.duration,
    tone: session.tone,
    interviewer: session.interviewer,
    status: session.status,
    // Only whether a JD was given; the text itself never goes back to the browser.
    hasJd: Boolean(session.jdText),
    reportId,
    progress: { nextIndex, answeredCount, scoreSum },
    questions: [...session.questions]
      .sort((a, b) => a.position - b.position)
      .map((q) => ({
        id: q.position + 1,
        question: q.text,
        category: q.category ?? "conceptual",
        difficulty: q.difficulty ?? "medium",
      })),
  };
}

/** Row for the dashboard / profile analytics (same keys the UI already reads). */
export function toClientSessionListItem(
  session: Pick<SessionLike, "topic" | "tone" | "status"> & { _id: unknown; createdAt?: Date },
  report: { _id: unknown; overallScore: number } | null,
) {
  return {
    id: String(session._id),
    topic: session.topic,
    tone: session.tone,
    status: session.status,
    created_at: (session.createdAt ?? new Date(0)).toISOString(),
    reports: report ? [{ id: String(report._id), overall_score: report.overallScore }] : [],
  };
}
