import { SESSION_STATUSES, type SessionStatus } from "@/models/session-status";

const LEGACY: Record<string, SessionStatus> = {
  in_progress: "live",
  active: "live",
  started: "live",
  generated: "ready",
  error: "failed",
};

/**
 * Map any status string the UI receives onto the PRD section 4 lifecycle.
 * Old values are translated; anything unrecognised is shown as 'pending'.
 */
export function normalizeStatus(raw: unknown): SessionStatus {
  if (typeof raw !== "string") return "pending";
  if ((SESSION_STATUSES as readonly string[]).includes(raw)) return raw as SessionStatus;
  return LEGACY[raw] ?? "pending";
}

export type StatusTone = "neutral" | "info" | "warning" | "danger";

export const STATUS_BADGE: Record<SessionStatus, { label: string; tone: StatusTone }> = {
  pending: { label: "Not started", tone: "neutral" },
  generating: { label: "Preparing", tone: "info" },
  ready: { label: "Not started", tone: "neutral" },
  live: { label: "In progress", tone: "warning" },
  grading: { label: "Generating report", tone: "info" },
  completed: { label: "Completed", tone: "neutral" },
  failed: { label: "Setup failed", tone: "danger" },
  abandoned: { label: "Abandoned", tone: "neutral" },
  report_failed: { label: "Report failed", tone: "danger" },
};

export const STATUS_TONE_CLASS: Record<StatusTone, string> = {
  neutral: "text-muted-foreground bg-muted/50 border-border",
  info: "text-sky-500 bg-sky-500/10 border-sky-500/20",
  warning: "text-amber-500 bg-amber-500/10 border-amber-500/20",
  danger: "text-red-500 bg-red-500/10 border-red-500/20",
};

/** Only these states have an interview or report the user can pick up again. */
export function canResume(status: SessionStatus): boolean {
  return status === "ready" || status === "live" || status === "grading" || status === "report_failed";
}
