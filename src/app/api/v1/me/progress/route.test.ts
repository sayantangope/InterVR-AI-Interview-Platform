import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { InterviewSession, Report } from "@/models";
import { getRequest, noParams, seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
});
after(stopTestDb);

const get = async () => (await import("./route")).GET(getRequest("/api/v1/me/progress"), noParams);

/** A completed session with two graded answers and a report. */
async function finished(userId: string, score: number, graded: number, completedAt: Date) {
  const s = await seedSession(userId, { status: "completed", questions: 2 });
  await InterviewSession.updateOne(
    { _id: s._id },
    {
      $set: {
        completedAt,
        difficulty: "Hard (Senior)",
        "questions.$[].attempts": [
          { attempt: 1, idempotencyKey: "k", grading: { accuracy: graded, depth: graded, communication: graded, overall: graded, feedback: "f" } },
        ],
      },
    },
  );
  const r = await Report.create({ sessionId: s._id, userId, overallScore: score, recommendation: "Hire", summary: "s" });
  return { s, r };
}

test("401 when signed out", async () => {
  env.signInAs(null);
  assert.equal((await get()).status, 401);
});

test("a new user gets empty lists and no-store", async () => {
  const res = await get();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual((await res.json()).data, { topics: [], weakAreas: [], history: [] });
});

test("returns trends, weak areas with a practise setup, and history, for the caller only", async () => {
  const { s, r } = await finished("user_a", 64, 3, new Date("2026-11-02T10:00:00Z"));
  await finished("user_b", 99, 1, new Date("2026-11-03T10:00:00Z"));
  const { data } = await (await get()).json();

  assert.deepEqual(data.topics, [
    { topic: "React", average: 64, count: 1, points: [{ at: "2026-11-02T10:00:00.000Z", score: 64, reportId: String(r._id) }] },
  ]);
  assert.deepEqual(data.weakAreas, [
    {
      topic: "React", category: "conceptual", averageScore: 3, answers: 2, sessionCount: 1,
      practice: { topics: ["React"], difficulty: "Medium (Junior/Mid)" },
    },
  ]);
  assert.equal(data.history.length, 1);
  assert.equal(data.history[0].id, String(s._id));
  assert.deepEqual(data.history[0].reports, [{ id: String(r._id), overall_score: 64 }]);
  assert.ok(!JSON.stringify(data).includes("user_b"));
});
