import { normalizeStatus } from "./status";

/** A session as `GET /api/v1/sessions` and `GET /api/v1/me/progress` return it. */
export interface SessionListItem {
  id: string;
  topic: string;
  tone: string;
  status: string;
  created_at: string;
  reports: { id: string; overall_score: number }[];
}

/** One row of the history table. */
export interface HistoryRow {
  id: string;
  reportId: string | null;
  date: string;
  type: string;
  persona: string;
  score: string;
  rawScore: number;
  status: ReturnType<typeof normalizeStatus>;
}

export function toHistoryRows(sessions: SessionListItem[]): HistoryRow[] {
  return sessions.map((sess) => {
    const report = sess.reports?.[0];
    return {
      id: sess.id,
      reportId: report?.id || null,
      date: new Date(sess.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
      type: sess.topic,
      persona: sess.tone,
      score: report ? `${report.overall_score}%` : "Pending",
      rawScore: report?.overall_score || 0,
      status: normalizeStatus(sess.status),
    };
  });
}
