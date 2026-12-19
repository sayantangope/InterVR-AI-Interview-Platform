import { DIFFICULTIES, type Difficulty } from "@/lib/interview/difficulty";

/**
 * Difficulty to pre-fill for "practise this next". Keeps the level of the
 * interview the weak area came from when the average was at least 5/10, and
 * goes one level easier below that. Anything unknown falls back to Medium, so
 * the result is always one of the DIFFICULTIES the session schema accepts.
 */
export function suggestDifficulty(current: string | null | undefined, averageScore: number): Difficulty {
  const index = DIFFICULTIES.findIndex((d) => d === current);
  if (index === -1) return DIFFICULTIES[1];
  return DIFFICULTIES[averageScore >= 5 ? index : Math.max(0, index - 1)];
}
