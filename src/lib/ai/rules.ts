import "server-only";
import { clampScore, type Grading } from "./schemas";

/** Answers shorter than this many words cannot score above SHORT_ANSWER_CAP overall (PRD 6). */
export const SHORT_ANSWER_WORDS = 15;
export const SHORT_ANSWER_CAP = 3;

export function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/**
 * Applies the server's grading rules on top of validated model output: scores
 * clamped to 0-10, and the overall score capped at 3 for very short answers.
 * Never trust the model to follow the cap itself.
 */
export function applyGradingRules(grading: Grading, answer: string): Grading {
  const next: Grading = {
    ...grading,
    accuracy_score: clampScore(grading.accuracy_score),
    depth_score: clampScore(grading.depth_score),
    communication_score: clampScore(grading.communication_score),
    overall_score: clampScore(grading.overall_score),
  };
  if (grading.confidence_score !== undefined) next.confidence_score = clampScore(grading.confidence_score);
  if (wordCount(answer) < SHORT_ANSWER_WORDS) {
    next.overall_score = Math.min(next.overall_score, SHORT_ANSWER_CAP);
  }
  return next;
}
