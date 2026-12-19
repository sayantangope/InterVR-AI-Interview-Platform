import "server-only";
import { connectDb } from "@/lib/db";
import { listRecentSessions, toSessionListItems } from "../interview-session/service";
import { reportsBySession } from "../reporting/service";
import { suggestDifficulty } from "./practice";
import { progressTrends, weakAreas } from "./repo";

/** How many sessions the history list on the progress page shows. */
export const HISTORY_LIMIT = 50;

/**
 * Everything the progress page shows, for one user: score trend per topic,
 * weak areas (with a ready-made "practise this next" setup) and history.
 */
export async function getProgress(userId: string) {
  await connectDb();
  const [topics, weak, sessions] = await Promise.all([
    progressTrends(userId),
    weakAreas(userId),
    listRecentSessions(userId, HISTORY_LIMIT),
  ]);
  const reports = await reportsBySession(
    userId,
    sessions.map((s) => String(s._id)),
  );

  return {
    topics: topics.map((t) => ({
      topic: t.topic,
      average: t.average,
      count: t.count,
      points: t.points.map((p) => ({ at: p.at.toISOString(), score: p.score, reportId: String(p.reportId) })),
    })),
    weakAreas: weak.map((w) => ({
      topic: w.topic,
      category: w.category,
      averageScore: w.averageScore,
      answers: w.answers,
      sessionCount: w.sessionCount,
      practice: { topics: [w.topic], difficulty: suggestDifficulty(w.difficulty, w.averageScore) },
    })),
    history: toSessionListItems(sessions, reports),
  };
}
