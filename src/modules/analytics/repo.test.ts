import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { InterviewSession, Report, type SessionStatus } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { progressTrends, weakAreas } from "./repo";

before(startTestDb);
beforeEach(clearTestDb);
after(stopTestDb);

const day = (n: number) => new Date(Date.UTC(2026, 10, n));

interface Answer {
  category?: string;
  scores: number[]; // one graded attempt per entry (the last one counts); NaN = ungraded
}

/** A session with one question per entry of `answers`. */
async function session(
  userId: string,
  opts: { topic?: string; status?: SessionStatus; completedAt?: Date | null; difficulty?: string; score?: number | null; answers?: Answer[] },
) {
  const completedAt = opts.completedAt === undefined ? day(1) : opts.completedAt;
  const doc = await InterviewSession.create({
    userId,
    topic: opts.topic ?? "React",
    difficulty: opts.difficulty ?? "Medium (Junior/Mid)",
    duration: "Short (15m)",
    tone: "Casual",
    interviewer: "male",
    status: opts.status ?? "completed",
    ...(completedAt ? { completedAt } : {}),
    questions: (opts.answers ?? []).map((a, position) => ({
      position,
      text: `Q${position}?`,
      category: a.category,
      attempts: a.scores.map((s, i) => ({
        attempt: i + 1,
        idempotencyKey: `k-${position}-${i}`,
        ...(Number.isNaN(s) ? {} : { grading: { accuracy: s, depth: s, communication: s, overall: s, feedback: "f" } }),
      })),
    })),
  });
  if (opts.score !== null && opts.score !== undefined) {
    await Report.create({ sessionId: doc._id, userId, overallScore: opts.score, recommendation: "Hire", summary: "s" });
  }
  return doc;
}

test("trends: one series per topic (a multi-topic session counts for each), oldest first", async () => {
  await session("u1", { topic: "React, SQL", completedAt: day(3), score: 70 });
  await session("u1", { topic: "React", completedAt: day(1), score: 50 });
  await session("u1", { topic: "SQL", completedAt: day(5), score: 90 });
  const trends = await progressTrends("u1");
  assert.deepEqual(trends.map((t) => [t.topic, t.count, t.average]), [["React", 2, 60], ["SQL", 2, 80]]);
  assert.deepEqual(trends[0].points.map((p) => p.score), [50, 70]);
  assert.deepEqual(trends[1].points.map((p) => p.score), [70, 90]);
});

test("trends: skip sessions that are not completed or have no report, and never show another user's", async () => {
  await session("u1", { score: 80 });
  await session("u1", { status: "grading", score: 10 });
  await session("u1", { status: "report_failed", score: 20 });
  await session("u1", { score: null });
  await session("u2", { score: 99 });
  const trends = await progressTrends("u1");
  assert.equal(trends.length, 1);
  assert.deepEqual(trends[0].points.map((p) => p.score), [80]);
});

test("trends: ignores a report that belongs to another user even if the sessionId matches", async () => {
  const s = await session("u1", { score: null });
  await Report.create({ sessionId: s._id, userId: "u2", overallScore: 100, recommendation: "Hire", summary: "s" });
  assert.deepEqual(await progressTrends("u1"), []);
});

test("weak areas: lowest average first, grouped by topic and category, needs 2 answers", async () => {
  await session("u1", {
    topic: "React",
    answers: [
      { category: "scenario", scores: [2] }, { category: "scenario", scores: [4] },
      { category: "coding", scores: [8] }, { category: "coding", scores: [9] },
      { category: "practical", scores: [1] }, // only one answer: not a weak area
    ],
  });
  const rows = await weakAreas("u1");
  assert.deepEqual(rows.map((r) => [r.topic, r.category, r.averageScore, r.answers]), [
    ["React", "scenario", 3, 2],
    ["React", "coding", 8.5, 2],
  ]);
});

test("weak areas: only the latest graded attempt of a question counts; ungraded attempts are ignored", async () => {
  await session("u1", {
    answers: [
      { category: "conceptual", scores: [1, 9] }, // retried: 9 counts
      { category: "conceptual", scores: [3, NaN] }, // latest attempt ungraded: 3 counts
      { category: "conceptual", scores: [NaN] }, // never graded: skipped
    ],
  });
  const [row] = await weakAreas("u1");
  assert.deepEqual([row.answers, row.averageScore], [2, 6]);
});

test("weak areas: only the last 5 completed sessions, a missing category is conceptual, other users never mix in", async () => {
  const two = [{ category: "coding", scores: [2] }, { category: "coding", scores: [2] }];
  for (let i = 1; i <= 6; i++) await session("u1", { completedAt: day(i), answers: i === 1 ? two : [{ scores: [8] }, { scores: [8] }] });
  await session("u1", { status: "live", completedAt: null, answers: two });
  await session("u2", { completedAt: day(7), answers: two });
  const rows = await weakAreas("u1");
  // day 1 (the old low-scoring session) is outside the last 5
  assert.deepEqual(rows.map((r) => [r.category, r.averageScore, r.answers, r.sessionCount]), [["conceptual", 8, 10, 5]]);
});

test("weak areas: reports the difficulty of the newest session in each group and honours top", async () => {
  await session("u1", { topic: "SQL", difficulty: "Easy (Intern)", completedAt: day(1), answers: [{ scores: [3] }, { scores: [3] }] });
  await session("u1", { topic: "SQL", difficulty: "Hard (Senior)", completedAt: day(2), answers: [{ scores: [3] }, { scores: [3] }] });
  await session("u1", { topic: "Go", completedAt: day(3), answers: [{ scores: [6] }, { scores: [6] }] });
  const rows = await weakAreas("u1", { top: 1 });
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].topic, rows[0].difficulty], ["SQL", "Hard (Senior)"]);
});
