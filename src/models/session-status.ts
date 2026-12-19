/**
 * Session status lifecycle (PRD section 4):
 * pending -> generating -> ready -> live -> grading -> completed,
 * with failed (question generation), report_failed, and abandoned.
 * Kept free of mongoose so client components can import it.
 */
export const SESSION_STATUSES = [
  "pending",
  "generating",
  "ready",
  "live",
  "grading",
  "completed",
  "failed",
  "abandoned",
  "report_failed",
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];
