import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Report } from "@/models";
import { addAttempt, setGrading } from "@/modules/interview-session/repo";
import { getRequest, idParams, seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
});
after(stopTestDb);

const get = async (id: string) =>
  (await import("./[id]/route")).GET(getRequest(`/api/v1/reports/${id}`), idParams(id));

async function reportFor(userId: string) {
  const s = await seedSession(userId, { status: "completed" });
  await addAttempt(String(s._id), userId, 0, { attempt: 1, transcript: "my answer", idempotencyKey: "k" });
  await setGrading(String(s._id), userId, 0, 1, { accuracy: 8, depth: 7, communication: 9, overall: 8, feedback: "Good", needsFollowup: false });
  return Report.create({
    sessionId: s._id, userId, overallScore: 81, recommendation: "Hire", summary: "Fine", strengths: ["a"], areasToImprove: ["b"],
    integritySummary: { tabSwitches: 2, blurs: 1, pastes: 0, gazeFlags: 0, flagged: true }, durationMinutes: 9, questionsAnswered: 1,
  });
}

test("401 signed out; another user's report and bad ids are 404", async () => {
  const mine = await reportFor("user_a");
  const theirs = await reportFor("user_b");
  env.signInAs(null);
  assert.equal((await get(String(mine._id))).status, 401);
  env.signInAs("user_a");
  assert.equal((await get(String(theirs._id))).status, 404);
  const missing = await get("nope");
  assert.equal(missing.status, 404);
  assert.deepEqual((await missing.json()).error, { code: "not_found", message: "Report not found.", retryable: false });
});

test("the owner gets the legacy-shaped report with a server-built breakdown and no rubric", async () => {
  const mine = await reportFor("user_a");
  const res = await get(String(mine._id));
  assert.equal(res.status, 200);
  const { report, session } = (await res.json()).data;
  assert.equal(report.overall_score, 81);
  assert.equal(report.recommendation, "Hire");
  assert.deepEqual(report.browser_anti_cheat, { isFlagged: true, tabSwitchCount: 2, windowBlurCount: 1, pasteCount: 0 });
  assert.equal(report.breakdown[0].answer_transcript, "my answer");
  assert.deepEqual(report.breakdown[0].score, { accuracy: 8, depth: 7, communication: 9 });
  assert.equal(session.topic, "React");
  assert.ok(!JSON.stringify(report).includes("SECRET-OUTLINE"));
});
