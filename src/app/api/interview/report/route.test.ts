import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { IntegrityEvent, InterviewSession, Report } from "@/models";
import { addAttempt, setGrading } from "@/modules/interview-session/repo";
import { insertEvents } from "@/modules/integrity/repo";
import { jsonRequest, seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockLlm, mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
const llm = mockLlm();
before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
});
after(stopTestDb);

const reportJson = (over: object = {}) => ({
  overall_score: 82, summary: "Solid performance.", strengths: ["Clear"], areas_to_improve: ["Depth"],
  recommendation: "Hire", ...over,
});
const generate = async (body: object) => {
  const { POST } = await import("./route");
  return POST(jsonRequest("/api/interview/report", body));
};
async function answered(startedMinutesAgo = 12) {
  const s = await seedSession("user_a", { status: "live", startedAt: new Date(Date.now() - startedMinutesAgo * 60_000) });
  await addAttempt(String(s._id), "user_a", 0, { attempt: 1, transcript: "my answer", idempotencyKey: "k" });
  await setGrading(String(s._id), "user_a", 0, 1, {
    accuracy: 8, depth: 7, communication: 9, overall: 8, feedback: "Good", needsFollowup: false,
  });
  return s;
}

test("401, 403, 404; and nothing to report is a 400", async () => {
  const mine = await seedSession("user_a", { status: "live" });
  const theirs = await seedSession("user_b", { status: "live" });
  env.signInAs(null);
  assert.equal((await generate({ sessionId: String(mine._id) })).status, 401);
  env.signInAs("user_a");
  assert.equal((await generate({ sessionId: String(theirs._id) })).status, 403);
  assert.equal((await generate({ sessionId: "507f1f77bcf86cd799439011" })).status, 404);
  assert.equal((await generate({ sessionId: String(mine._id) })).status, 400);
  assert.equal(llm.calls(), 0);
});

test("creates the report: duration set, score clamped, recommendation stored, integrity from the server (P6, P18, P20)", async () => {
  const s = await answered(12);
  await insertEvents("user_a", String(s._id), [{ type: "tab_hidden" }, { type: "paste" }, { type: "gaze_away" }]);
  llm.respondWith(reportJson({ overall_score: 250 }));

  // The client's claim of a clean interview is ignored.
  const res = await generate({ sessionId: String(s._id), browserAntiCheatSummary: { isFlagged: false, tabSwitchCount: 0 } });
  assert.equal(res.status, 200);
  const { reportId } = await res.json();

  const report = await Report.findById(reportId).lean();
  assert.equal(report!.userId, "user_a");
  assert.equal(report!.overallScore, 100);
  assert.equal(report!.recommendation, "Hire");
  assert.equal(report!.questionsAnswered, 1);
  assert.ok(report!.durationMinutes! >= 11 && report!.durationMinutes! <= 13, `duration ${report!.durationMinutes}`);
  assert.deepEqual(
    { t: report!.integritySummary!.tabSwitches, p: report!.integritySummary!.pastes, g: report!.integritySummary!.gazeFlags, f: report!.integritySummary!.flagged },
    { t: 1, p: 1, g: 1, f: true },
  );
  const doc = await InterviewSession.findById(s._id).lean();
  assert.equal(doc!.status, "completed");
  assert.ok(doc!.completedAt);
});

test("one report per session: a repeat call returns the same report and makes no model call (P7)", async () => {
  const s = await answered();
  llm.respondWith(reportJson());
  const first = await (await generate({ sessionId: String(s._id) })).json();
  const calls = llm.calls();
  const second = await (await generate({ sessionId: String(s._id) })).json();
  assert.equal(second.reportId, first.reportId);
  assert.equal(llm.calls(), calls);
  assert.equal(await Report.countDocuments({ sessionId: s._id }), 1);
});

test("a failure marks the session report_failed and the retry succeeds", async () => {
  const s = await answered();
  llm.fail();
  assert.equal((await generate({ sessionId: String(s._id) })).status, 500);
  assert.equal((await InterviewSession.findById(s._id).lean())!.status, "report_failed");
  assert.equal(await Report.countDocuments({}), 0);

  llm.respondWith(reportJson({ recommendation: "Nonsense" })); // invalid value falls back to the score band
  const res = await generate({ sessionId: String(s._id) });
  assert.equal(res.status, 200);
  assert.equal((await Report.findOne({}).lean())!.recommendation, "Hire");
  assert.equal((await InterviewSession.findById(s._id).lean())!.status, "completed");
});

test("a session that is not ready/live cannot be reported (409) and unusable model output is a 502", async () => {
  const pending = await seedSession("user_a", { status: "pending", questions: 1 });
  await addAttempt(String(pending._id), "user_a", 0, { attempt: 1, transcript: "x", idempotencyKey: "k" });
  assert.equal((await generate({ sessionId: String(pending._id) })).status, 409);

  const s = await answered();
  llm.respondWith({ overall_score: "great" });
  assert.equal((await generate({ sessionId: String(s._id) })).status, 502);
  assert.equal(await IntegrityEvent.countDocuments({}), 0);
});
