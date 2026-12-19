import { InterviewSession, Report } from "@/models";
import { assertUserId } from "@/lib/ids";

export interface TrendPoint {
  at: Date;
  score: number; // report overallScore, 0-100
  reportId: unknown;
  sessionId: unknown;
}

export interface TopicTrend {
  topic: string;
  average: number;
  count: number;
  points: TrendPoint[]; // oldest first
}

export interface WeakAreaRow {
  topic: string;
  category: string;
  averageScore: number; // grading.overall, 0-10
  answers: number;
  sessionCount: number;
  difficulty: string;
}

/** A session stores its topics as "A, B"; this yields one trimmed, non-empty name per topic. */
const topicsOf = {
  $filter: {
    input: { $map: { input: { $split: ["$topic", ","] }, as: "t", in: { $trim: { input: "$$t" } } } },
    as: "t",
    cond: { $ne: ["$$t", ""] },
  },
};

/** The user's newest completed sessions. Every pipeline here starts with this, so it is always one user's data and uses the userId_status_completedAt index. */
const newestCompleted = (userId: string, limit: number) => [
  { $match: { userId: assertUserId(userId), status: "completed", completedAt: { $exists: true } } },
  { $sort: { completedAt: -1 as const } },
  { $limit: limit },
];

/**
 * Report score over time for each topic, from the user's last `limit`
 * completed sessions. A session with several topics counts once for each.
 * Sessions without a report are left out.
 */
export function progressTrends(userId: string, limit = 50): Promise<TopicTrend[]> {
  const uid = assertUserId(userId);
  return InterviewSession.aggregate<TopicTrend>([
    ...newestCompleted(uid, limit),
    {
      $lookup: {
        from: Report.collection.name,
        localField: "_id",
        foreignField: "sessionId",
        pipeline: [{ $match: { userId: uid } }, { $project: { overallScore: 1 } }],
        as: "report",
      },
    },
    { $unwind: "$report" },
    { $project: { completedAt: 1, topics: topicsOf, score: "$report.overallScore", reportId: "$report._id" } },
    { $unwind: "$topics" },
    { $sort: { topics: 1, completedAt: 1 } },
    {
      $group: {
        _id: "$topics",
        points: { $push: { at: "$completedAt", score: "$score", reportId: "$reportId", sessionId: "$_id" } },
        average: { $avg: "$score" },
        count: { $sum: 1 },
      },
    },
    { $sort: { count: -1, _id: 1 } },
    { $project: { _id: 0, topic: "$_id", average: { $round: ["$average", 1] }, count: 1, points: 1 } },
  ]);
}

/**
 * Lowest-scoring topic and question category over the user's last `lastN`
 * completed sessions. Each question counts once, with its latest graded
 * attempt. A group needs at least `minAnswers` answers, so one bad answer is
 * not reported as a weak area.
 */
export function weakAreas(userId: string, { lastN = 5, top = 5, minAnswers = 2 } = {}): Promise<WeakAreaRow[]> {
  return InterviewSession.aggregate<WeakAreaRow>([
    ...newestCompleted(userId, lastN),
    { $project: { difficulty: 1, topics: topicsOf, questions: 1 } },
    { $unwind: "$questions" },
    {
      // Attempts are stored in the order they were made, so the last graded one is the latest.
      $addFields: {
        latest: {
          $arrayElemAt: [
            { $filter: { input: { $ifNull: ["$questions.attempts", []] }, as: "a", cond: { $isNumber: "$$a.grading.overall" } } },
            -1,
          ],
        },
      },
    },
    { $match: { "latest.grading.overall": { $exists: true } } },
    {
      $project: {
        difficulty: 1,
        topics: 1,
        overall: "$latest.grading.overall",
        category: { $ifNull: ["$questions.category", "conceptual"] },
      },
    },
    { $unwind: "$topics" },
    {
      $group: {
        _id: { topic: "$topics", category: "$category" },
        avgScore: { $avg: "$overall" },
        answers: { $sum: 1 },
        sessions: { $addToSet: "$_id" },
        difficulty: { $first: "$difficulty" }, // newest session first
      },
    },
    { $match: { answers: { $gte: minAnswers } } },
    { $sort: { avgScore: 1, answers: -1, "_id.topic": 1, "_id.category": 1 } },
    { $limit: top },
    {
      $project: {
        _id: 0,
        topic: "$_id.topic",
        category: "$_id.category",
        averageScore: { $round: ["$avgScore", 1] },
        answers: 1,
        sessionCount: { $size: "$sessions" },
        difficulty: 1,
      },
    },
  ]);
}
