import type { InterviewSessionDoc } from "@/models";

type Question = InterviewSessionDoc["questions"][number];

/** True when the candidate said or submitted anything for this question. */
export function isAnswered(q: Pick<Question, "attempts">): boolean {
  return (q.attempts ?? []).some((a) => Boolean(a.transcript?.trim()) || Boolean(a.code));
}

/**
 * Per-question breakdown in the shape the report page renders. Built from the
 * stored attempts (latest verbal attempt, latest code attempt), never from
 * anything the client sent.
 */
export function buildBreakdown(questions: Question[]) {
  return [...questions]
    .sort((a, b) => a.position - b.position)
    .filter(isAnswered)
    .map((q) => {
      const attempts = q.attempts ?? [];
      const verbal = [...attempts].reverse().find((a) => a.transcript?.trim());
      const graded = [...attempts].reverse().find((a) => a.grading && a.transcript?.trim());
      const coded = [...attempts].reverse().find((a) => a.code);
      const g = graded?.grading;
      const c = coded?.codeAnalysis;
      return {
        question: q.text,
        answer_transcript: verbal?.transcript ?? "",
        score: g ? { accuracy: g.accuracy, depth: g.depth, communication: g.communication } : null,
        feedback: g?.feedback,
        code_submission: coded?.code ?? null,
        code_language: coded?.codeLanguage ?? null,
        code_analysis: c
          ? {
              verdict: c.verdict,
              time_complexity: c.timeComplexity,
              space_complexity: c.spaceComplexity,
              correctness_score: c.correctnessScore,
              quality_score: c.qualityScore,
              overall_feedback: c.feedback,
            }
          : null,
      };
    });
}
