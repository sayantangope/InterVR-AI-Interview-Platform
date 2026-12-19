import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Types } from "mongoose";
import { IntegrityEvent, InterviewSession, Report, UsageLedger } from "@/models";
import { addAttempt, setGrading } from "@/modules/interview-session/repo";
import { insertEvents } from "@/modules/integrity/repo";
import { gradingJson, idParams, jsonRequest, LONG_ANSWER, seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockLlm, mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
const llm = mockLlm();
// Imported lazily: queue.ts is server-only, which mockRouteEnv() stubs first.
type Scheduler = (task: () => Promise<void>) => void;
const setInlineSchedulerForTests = async (s: Scheduler | null) =>
  (await import("@/lib/queue")).setInlineSchedulerForTests(s);
before(startTestDb);
let queued: (() => Promise<void>)[] = [];
beforeEach(async () => {
  queued = [];
  await setInlineSchedulerForTests((task) => void queued.push(task));
  await clearTestDb();
  env.signInAs("user_a");
  llm.onCall(null);
});
after(async () => {
  await setInlineSchedulerForTests(null);
  await stopTestDb();
});

const reportJson = (over: object = {}) => ({
  overall_score: 82, summary: "Solid performance.", strengths: ["Clear"], areas_to_improve: ["Depth"],
  recommendation: "Hire", ...over,
});
const generate = async (body: { sessionId: string } & Record<string, unknown>) => {
  const { POST } = await import("./route");
  // The session id is in the path; any other body content is ignored (never trusted).
  const { sessionId, ...rest } = body;
  const res = await POST(jsonRequest(`/api/v1/sessions/${sessionId}/complete`, rest), idParams(sessionId));
  return res;
};
/** Runs the jobs the route queued, as Next's after() would once the response is sent. */
const runQueued = async () => {
  const tasks = queued;
  queued = [];
  for (const t of tasks) await t();
};
/** Request a report, run its job, and return the final report id (or null). */
const complete = async (sessionId: string) => {
  const res = await generate({ sessionId });
  await runQueued();
  return res;
};
async function answered(startedMinutesAgo = 12) {
  const s = await seedSession("user_a", { status: "live", startedAt: new Date(Date.now() - startedMinutesAgo * 60_000) });
  await addAttempt(String(s._id), "user_a", 0, { attempt: 1, transcript: "my answer", idempotencyKey: "k" });
  await setGrading(String(s._id), "user_a", 0, 1, {
    accuracy: 8, depth: 7, communication: 9, overall: 8, feedback: "Good", needsFollowup: false,
  });
  return s;
}

const statusOf = async (id: unknown) => (await InterviewSession.findById(id).lean())!.status;
const reportFor = (id: unknown) => Report.findOne({ sessionId: new Types.ObjectId(String(id)) }).lean();
const existingReport = (sessionId: Types.ObjectId) =>
  Report.create({ sessionId, userId: "user_a", overallScore: 64, recommendation: "Maybe", summary: "Earlier report" });
const setStatus = (id: unknown, status: string, ageMinutes = 0) =>
  InterviewSession.collection.updateOne(
    { _id: new Types.ObjectId(String(id)) },
    { $set: { status, updatedAt: new Date(Date.now() - ageMinutes * 60_000) } },
  );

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
  assert.equal(queued.length, 0);
  assert.equal(llm.calls(), 0);
});

test("202: the route queues one job and answers before any model call (P6)", async () => {
  const s = await answered(20);
  const res = await generate({ sessionId: String(s._id) });
  assert.equal(res.status, 202);
  assert.deepEqual((await res.json()).data, { status: "grading" });
  assert.equal(queued.length, 1);
  assert.equal(llm.calls(), 0, "the model runs in the job, not in the request");
  const doc = await InterviewSession.findById(s._id).lean();
  assert.equal(doc!.status, "grading");
  assert.ok(doc!.completedAt, "completedAt is stored before the job runs");
});

test("the job creates the report: duration set, score clamped, recommendation stored, integrity from the server (P6, P18, P20)", async () => {
  const s = await answered(12);
  await insertEvents("user_a", String(s._id), [{ type: "tab_hidden" }, { type: "paste" }, { type: "gaze_away" }]);
  llm.respondWith(reportJson({ overall_score: 250 }));

  // The client's claim of a clean interview is ignored.
  const res = await complete(String(s._id));
  assert.equal(res.status, 202);

  const report = await reportFor(s._id);
  assert.equal(report!.userId, "user_a");
  assert.equal(report!.overallScore, 100);
  assert.equal(report!.recommendation, "Hire");
  assert.equal(report!.questionsAnswered, 1);
  assert.ok(report!.durationMinutes! >= 11 && report!.durationMinutes! <= 13, `duration ${report!.durationMinutes}`);
  assert.deepEqual(
    { t: report!.integritySummary!.tabSwitches, p: report!.integritySummary!.pastes, g: report!.integritySummary!.gazeFlags, f: report!.integritySummary!.flagged },
    { t: 1, p: 1, g: 1, f: true },
  );
  assert.equal(await statusOf(s._id), "completed");
  const row = await UsageLedger.findOne({ operation: "report" }).lean();
  assert.deepEqual([row!.kind, row!.userId, String(row!.sessionId)], ["llm", "user_a", String(s._id)]);
});

test("a repeat request while the job is pending returns 202 and queues nothing more", async () => {
  const s = await answered();
  assert.equal((await generate({ sessionId: String(s._id) })).status, 202);
  assert.equal((await generate({ sessionId: String(s._id) })).status, 202);
  assert.equal(queued.length, 1);
});

test("one report per session: a repeat after completion returns it (200) with no new job or model call (P7)", async () => {
  const s = await answered();
  llm.respondWith(reportJson());
  await complete(String(s._id));
  const calls = llm.calls();
  const report = await reportFor(s._id);
  const again = await generate({ sessionId: String(s._id) });
  assert.equal(again.status, 200);
  assert.deepEqual((await again.json()).data, { status: "completed", reportId: String(report!._id) });
  assert.equal(queued.length, 0);
  assert.equal(llm.calls(), calls);
  assert.equal(await Report.countDocuments({ sessionId: s._id }), 1);
});

test("a failed job marks the session report_failed and a retry succeeds", async () => {
  const s = await answered();
  llm.fail();
  assert.equal((await complete(String(s._id))).status, 202);
  assert.equal(await statusOf(s._id), "report_failed");
  assert.equal(await Report.countDocuments({}), 0);

  llm.respondWith(reportJson({ recommendation: "Nonsense" })); // invalid value falls back to the score band
  assert.equal((await complete(String(s._id))).status, 202);
  assert.equal((await reportFor(s._id))!.recommendation, "Hire");
  assert.equal(await statusOf(s._id), "completed");
});

test("a session that is not ready/live cannot be reported (409); unusable model output fails the job", async () => {
  const pending = await seedSession("user_a", { status: "pending", questions: 1 });
  await addAttempt(String(pending._id), "user_a", 0, { attempt: 1, transcript: "x", idempotencyKey: "k" });
  assert.equal((await generate({ sessionId: String(pending._id) })).status, 409);
  assert.equal(queued.length, 0);

  const s = await answered();
  llm.respondWith({ overall_score: "great" });
  await complete(String(s._id));
  assert.equal(await statusOf(s._id), "report_failed");
  assert.equal(await IntegrityEvent.countDocuments({}), 0);
});

const noSleep = (log: number[] = []) => async (ms: number) => void log.push(ms);

test("a retryable error is retried (2 s, then 4 s) up to 3 attempts, then the session is report_failed", async () => {
  const { runReportPipeline } = await import("@/jobs/pipeline");
  const s = await answered();
  await generate({ sessionId: String(s._id) });
  queued = [];
  const { AiUnavailableError } = await import("@/lib/model-output");
  llm.fail(new AiUnavailableError());
  const waits: number[] = [];
  const before = llm.calls();
  await assert.rejects(runReportPipeline({ userId: "user_a", sessionId: String(s._id) }, noSleep(waits)));
  assert.deepEqual(waits, [2000, 4000]);
  assert.ok(llm.calls() - before >= 3, "the model was tried on every attempt");
  assert.equal(await statusOf(s._id), "report_failed");
});

test("running the pipeline twice creates one report and one model call (P7)", async () => {
  const { runReportPipeline } = await import("@/jobs/pipeline");
  const s = await answered();
  llm.respondWith(reportJson());
  await generate({ sessionId: String(s._id) });
  const before = llm.calls();
  const start = { userId: "user_a", sessionId: String(s._id) };
  await runReportPipeline(start, noSleep());
  await runReportPipeline(start, noSleep());
  assert.equal(await Report.countDocuments({ sessionId: s._id }), 1);
  assert.equal(llm.calls() - before, 1);
});

test("a retry after report_failed reuses the saved draft: no second model call", async () => {
  const { runReportPipeline } = await import("@/jobs/pipeline");
  const s = await answered();
  llm.respondWith(reportJson());
  await generate({ sessionId: String(s._id) });
  queued = [];
  const start = { userId: "user_a", sessionId: String(s._id) };
  // Break only the save step: the draft is stored first.
  await InterviewSession.collection.updateOne({ _id: s._id }, { $set: { "reportDraft.overallScore": 500 } });
  await assert.rejects(runReportPipeline(start, noSleep()));
  assert.equal(await statusOf(s._id), "report_failed");
  const calls = llm.calls();
  await InterviewSession.collection.updateOne({ _id: s._id }, { $set: { "reportDraft.overallScore": 70 } });
  assert.equal((await generate({ sessionId: String(s._id) })).status, 202);
  await runQueued();
  assert.equal(llm.calls(), calls, "the draft is reused");
  assert.equal((await reportFor(s._id))!.overallScore, 70);
  assert.equal(await statusOf(s._id), "completed");
});

test("a job for a session that is not grading does nothing", async () => {
  const { runReportPipeline } = await import("@/jobs/pipeline");
  const s = await answered();
  const before = llm.calls();
  await runReportPipeline({ userId: "user_a", sessionId: String(s._id) }, noSleep());
  assert.equal(llm.calls(), before);
  assert.equal(await statusOf(s._id), "live");
});

test("an existing report is returned without a job or model call and completes a stuck session (P7)", async () => {
  for (const stuck of ["grading", "report_failed"]) {
    const s = await answered();
    const report = await existingReport(s._id);
    await setStatus(s._id, stuck);
    const before = llm.calls();
    const res = await generate({ sessionId: String(s._id) });
    assert.equal(res.status, 200, stuck);
    assert.equal((await res.json()).data.reportId, String(report._id));
    assert.equal(queued.length, 0);
    assert.equal(llm.calls(), before, `no model call from ${stuck}`);
    assert.equal(await statusOf(s._id), "completed", stuck);
  }
});

test("a fresh 'grading' session is not queued twice, a stale one is taken over", async () => {
  const s = await answered();
  await setStatus(s._id, "grading", 0);
  assert.equal((await generate({ sessionId: String(s._id) })).status, 202);
  assert.equal(queued.length, 0);

  await setStatus(s._id, "grading", 10);
  llm.respondWith(reportJson());
  assert.equal((await complete(String(s._id))).status, 202);
  assert.equal(await statusOf(s._id), "completed");
  assert.equal(await Report.countDocuments({ sessionId: s._id }), 1);
});

test("if the job cannot be queued the request is a retryable 503 and the session is report_failed", async () => {
  const s = await answered();
  await setInlineSchedulerForTests(() => {
    throw new Error("queue down");
  });
  const res = await generate({ sessionId: String(s._id) });
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error.retryable, true);
  assert.equal(await statusOf(s._id), "report_failed");

  await setInlineSchedulerForTests((task) => void queued.push(task));
  llm.respondWith(reportJson());
  assert.equal((await complete(String(s._id))).status, 202);
  assert.equal(await statusOf(s._id), "completed");
});

test("GET status: owner sees grading then completed with the report id; others get 403", async () => {
  const { GET } = await import("../status/route");
  const status = (id: string) => GET(jsonRequest(`/api/v1/sessions/${id}/status`, {}), idParams(id));
  const s = await answered();
  const id = String(s._id);
  llm.respondWith(reportJson());
  await generate({ sessionId: id });
  assert.deepEqual((await (await status(id)).json()).data, { status: "grading", reportId: null, step: null });
  await runQueued();
  const done = (await (await status(id)).json()).data;
  assert.equal(done.status, "completed");
  assert.equal(done.reportId, String((await reportFor(s._id))!._id));
  env.signInAs("user_b");
  assert.equal((await status(id)).status, 403);
  env.signInAs(null);
  assert.equal((await status(id)).status, 401);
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
  assert.equal((await complete(id)).status, 202);
  seenStatuses.push(await statusOf(id));

  assert.deepEqual(seenStatuses, ["pending", "generating", "ready", "live", "grading", "completed"]);
});
