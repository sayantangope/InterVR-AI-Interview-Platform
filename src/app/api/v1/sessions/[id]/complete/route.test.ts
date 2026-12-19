import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Types } from "mongoose";
import { IntegrityEvent, InterviewSession, Report } from "@/models";
import { addAttempt, setGrading } from "@/modules/interview-session/repo";
import { insertEvents } from "@/modules/integrity/repo";
import { gradingJson, idParams, jsonRequest, LONG_ANSWER, seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockLlm, mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
const llm = mockLlm();
before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
  llm.onCall(null);
});
after(stopTestDb);

const reportJson = (over: object = {}) => ({
  overall_score: 82, summary: "Solid performance.", strengths: ["Clear"], areas_to_improve: ["Depth"],
  recommendation: "Hire", ...over,
});
const generate = async (body: { sessionId: string } & Record<string, unknown>) => {
  const { POST } = await import("./route");
  // The session id is in the path; any other body content is ignored (never trusted).
  const { sessionId, ...rest } = body;
  return POST(jsonRequest(`/api/v1/sessions/${sessionId}/complete`, rest), idParams(sessionId));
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
  const empty = await generate({ sessionId: String(mine._id) });
  assert.equal(empty.status, 400);
  assert.equal((await empty.json()).error.message, "No answers to generate report from");
  assert.equal(llm.calls(), 0);
});

test("creates the report: duration set, score clamped, recommendation stored, integrity from the server (P6, P18, P20)", async () => {
  const s = await answered(12);
  await insertEvents("user_a", String(s._id), [{ type: "tab_hidden" }, { type: "paste" }, { type: "gaze_away" }]);
  llm.respondWith(reportJson({ overall_score: 250 }));

  // The client's claim of a clean interview is ignored.
  const res = await generate({ sessionId: String(s._id), browserAntiCheatSummary: { isFlagged: false, tabSwitchCount: 0 } });
  assert.equal(res.status, 200);
  const { reportId } = (await res.json()).data;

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
  const first = (await (await generate({ sessionId: String(s._id) })).json()).data;
  const calls = llm.calls();
  const second = (await (await generate({ sessionId: String(s._id) })).json()).data;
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

const statusOf = async (id: unknown) => (await InterviewSession.findById(id).lean())!.status;
const existingReport = (sessionId: Types.ObjectId) =>
  Report.create({ sessionId, userId: "user_a", overallScore: 64, recommendation: "Maybe", summary: "Earlier report" });
const setStatus = (id: unknown, status: string, ageMinutes = 0) =>
  InterviewSession.collection.updateOne(
    { _id: new Types.ObjectId(String(id)) },
    { $set: { status, updatedAt: new Date(Date.now() - ageMinutes * 60_000) } },
  );

test("two simultaneous requests produce exactly one report and one model call (P7)", async () => {
  const s = await answered();
  llm.respondWith(reportJson());
  const callsBefore = llm.calls();
  const [a, b] = await Promise.all([generate({ sessionId: String(s._id) }), generate({ sessionId: String(s._id) })]);
  const statuses = [a.status, b.status].sort();
  assert.ok(statuses[0] === 200 && (statuses[1] === 200 || statuses[1] === 409), `got ${statuses}`);
  assert.equal(await Report.countDocuments({ sessionId: s._id }), 1);
  assert.equal(llm.calls() - callsBefore, 1);
  assert.equal(await statusOf(s._id), "completed");
});

test("an existing report is returned without a model call and completes a stuck session (P7)", async () => {
  for (const stuck of ["grading", "report_failed"]) {
    const s = await answered();
    const report = await existingReport(s._id);
    await setStatus(s._id, stuck);
    const before = llm.calls();
    const res = await generate({ sessionId: String(s._id) });
    assert.equal(res.status, 200, stuck);
    assert.equal((await res.json()).data.reportId, String(report._id));
    assert.equal(llm.calls(), before, `no model call from ${stuck}`);
    assert.equal(await statusOf(s._id), "completed", stuck);
  }
});

test("a session that is already being graded is refused, a stale one is taken over", async () => {
  const s = await answered();
  llm.respondWith(reportJson());
  await setStatus(s._id, "grading", 0);
  const callsBefore = llm.calls();
  assert.equal((await generate({ sessionId: String(s._id) })).status, 409);
  assert.equal(llm.calls(), callsBefore);
  assert.equal(await statusOf(s._id), "grading");

  await setStatus(s._id, "grading", 10);
  const res = await generate({ sessionId: String(s._id) });
  assert.equal(res.status, 200);
  assert.equal(await statusOf(s._id), "completed");
  assert.equal(await Report.countDocuments({ sessionId: s._id }), 1);
});

test("completedAt and 'grading' are stored before the model runs, and a retry keeps completedAt (P6)", async () => {
  const s = await answered(20);
  let seen: { status?: string; completedAt?: Date | null } = {};
  llm.onCall(async () => {
    const doc = await InterviewSession.findById(s._id).lean();
    seen = { status: doc!.status, completedAt: doc!.completedAt };
  });
  llm.fail();
  assert.equal((await generate({ sessionId: String(s._id) })).status, 500);
  assert.equal(seen.status, "grading");
  assert.ok(seen.completedAt, "completedAt set before generation");
  assert.equal(await statusOf(s._id), "report_failed");

  await new Promise((r) => setTimeout(r, 25));
  llm.respondWith(reportJson());
  assert.equal((await generate({ sessionId: String(s._id) })).status, 200);
  const doc = await InterviewSession.findById(s._id).lean();
  assert.equal(doc!.completedAt!.getTime(), seen.completedAt!.getTime(), "retry keeps the original end time");
  const report = await Report.findOne({ sessionId: s._id }).lean();
  assert.ok(report!.durationMinutes! >= 19 && report!.durationMinutes! <= 21, `duration ${report!.durationMinutes}`);
});

test("a saved report keeps its recommendation, clamped score and the session ends 'completed' (P20)", async () => {
  const s = await answered();
  llm.respondWith(reportJson({ overall_score: -30, recommendation: "No Hire" }));
  const { reportId } = (await (await generate({ sessionId: String(s._id) })).json()).data;
  const report = await Report.findById(reportId).lean();
  assert.equal(report!.overallScore, 0);
  assert.equal(report!.recommendation, "No Hire");
});

test("a session walks pending -> generating -> ready -> live -> grading -> completed", async () => {
  const s = await seedSession("user_a", { status: "pending", questions: 0 });
  const id = String(s._id);
  const seenStatuses: string[] = [];
  const record = async () => void seenStatuses.push(await statusOf(id));

  seenStatuses.push(await statusOf(id));
  llm.onCall(record);
  llm.respondWith({
    questions: Array.from({ length: 2 }, (_, i) => ({
      id: i + 1, question: `Generated ${i + 1}?`, category: "conceptual", difficulty: "medium",
      expected_answer_outline: "outline", follow_up_hint: "hint",
    })),
  });
  const { POST: generateQuestions } = await import("../questions/route");
  assert.equal((await generateQuestions(jsonRequest(`/api/v1/sessions/${id}/questions`, {}), idParams(id))).status, 200);
  seenStatuses.push(await statusOf(id));

  const { POST: grade } = await import("../turns/route");
  llm.onCall(null);
  llm.respondWith(gradingJson());
  assert.equal(
    (await grade(jsonRequest(`/api/v1/sessions/${id}/turns`, { questionIndex: 0, answer: LONG_ANSWER }), idParams(id))).status,
    200,
  );
  seenStatuses.push(await statusOf(id));
  assert.ok((await InterviewSession.findById(id).lean())!.startedAt, "startedAt is set when the first answer arrives");

  llm.onCall(record);
  llm.respondWith(reportJson());
  assert.equal((await generate({ sessionId: id })).status, 200);
  seenStatuses.push(await statusOf(id));

  assert.deepEqual(seenStatuses, ["pending", "generating", "ready", "live", "grading", "completed"]);
});
