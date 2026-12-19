interface AttemptLike {
  grading?: { overall?: number | null } | null;
}

interface QuestionLike {
  position: number;
  attempts?: AttemptLike[] | null;
}

export interface ResumeProgress {
  /** Index of the first question that still needs an answer (questions.length when all are done). */
  nextIndex: number;
  /** Graded answers so far, follow-up answers included (what the live page counts). */
  answeredCount: number;
  /** Sum of graded `overall * 10` (0-10 scale to percent), as the live page accumulates it. */
  scoreSum: number;
}

/**
 * Where to continue an interview. A question is answered once any of its
 * attempts has a grading; we continue after the highest answered position.
 * A follow-up that was asked but not answered is not asked again on resume:
 * the main question already has its grade.
 */
export function resumeProgress(questions: QuestionLike[]): ResumeProgress {
  let lastAnswered = -1;
  let answeredCount = 0;
  let scoreSum = 0;
  for (const q of questions) {
    const graded = (q.attempts ?? []).filter((a) => a.grading);
    if (graded.length === 0) continue;
    lastAnswered = Math.max(lastAnswered, q.position);
    for (const a of graded) {
      answeredCount += 1;
      scoreSum += (a.grading?.overall ?? 0) * 10;
    }
  }
  // Positions are 0..n-1 and ordered, so this is the next question's index.
  return { nextIndex: lastAnswered + 1, answeredCount, scoreSum };
}
