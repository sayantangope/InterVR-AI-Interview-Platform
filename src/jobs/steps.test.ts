import assert from "node:assert/strict";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { InterviewSession, Profile, Report } from "@/models";
import { addAttempt, setGrading } from "@/modules/interview-session/repo";
import { seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockLlm, mockRouteEnv } from "@/test/route-mocks";

mockRouteEnv();
const llm = mockLlm();
const steps = () => import("./steps");
const pipeline = () => import("./pipeline");
const email = () => import("@/lib/email");

before(startTestDb);
after(stopTestDb);
beforeEach(async () => {
  await clearTestDb();
  llm.respondWith({ overall_score: 80, summary: "Good.", strengths: ["a"], areas_to_improve: ["b"], recommendation: "Hire" });
});
afterEach(async () => {
  (await email()).setSesClientForTests(null);
  delete process.env.EMAIL_DRIVER;
  delete process.env.SES_FROM_EMAIL;
});

const noSleep = async () => {};

async function gradingSession() {
  const s = await seedSession("user_a", { status: "live", startedAt: new Date(Date.now() - 10 * 60_000) });
  await addAttempt(String(s._id), "user_a", 0, { attempt: 1, transcript: "answer", idempotencyKey: "k" });
  await setGrading(String(s._id), "user_a", 0, 1, { accuracy: 8, depth: 6, communication: 7, overall: 7, feedback: "ok", needsFollowup: false });
  await InterviewSession.updateOne({ _id: s._id }, { $set: { status: "grading", completedAt: new Date() } });
  return { userId: "user_a", sessionId: String(s._id) };
}

test("aggregateScores counts answers, averages scores and reports the duration", async () => {
  const { aggregateScores } = await steps();
  const start = await gradingSession();
  const out = await aggregateScores(start);
  assert.equal(out.done, false);
  assert.equal(out.questionsAnswered, 1);
  assert.equal(out.averageScore, 7);
  assert.ok(out.durationMinutes! >= 9 && out.durationMinutes! <= 11);
});

test("aggregateScores is done for a session that is not grading", async () => {
  const { aggregateScores } = await steps();
  const s = await seedSession("user_a", { status: "live" });
  assert.equal((await aggregateScores({ userId: "user_a", sessionId: String(s._id) })).done, true);
});

test("steps reject malformed state and never leak the original error message", async () => {
  const { aggregateScores, JobStepError } = await steps();
  await assert.rejects(aggregateScores({ userId: "user_a", sessionId: "nope" }));
  const { saveReport } = await steps();
  const start = await gradingSession(); // no draft yet: saveReport fails
  await assert.rejects(saveReport(start), (e: Error) => e instanceof JobStepError && e.message === "job step failed");
});

test("the pipeline sends the report email once, even when run again", async () => {
  const { runReportPipeline } = await pipeline();
  const start = await gradingSession();
  await Profile.create({ userId: "user_a", email: "ada@example.com", name: "Ada Lovelace" });
  const lines: string[] = [];
  const original = console.info;
  console.info = (...a: unknown[]) => void lines.push(a.join(" "));
  try {
    await runReportPipeline(start, noSleep);
    await runReportPipeline(start, noSleep);
  } finally {
    console.info = original;
  }
  assert.equal(lines.filter((l) => l.includes("Your InterVR report is ready")).length, 1);
  assert.ok((await Report.findOne({ userId: "user_a" }).lean())!.emailedAt);
});

test("a failing email send leaves the report saved and the session completed, and releases the claim", async () => {
  const { runReportPipeline } = await pipeline();
  const start = await gradingSession();
  await Profile.create({ userId: "user_a", email: "ada@example.com" });
  process.env.EMAIL_DRIVER = "ses";
  process.env.SES_FROM_EMAIL = "reports@example.com";
  (await email()).setSesClientForTests({ send: async () => { throw new Error("ses down"); } } as never);
  await runReportPipeline(start, noSleep); // does not throw
  assert.equal((await InterviewSession.findById(start.sessionId).lean())!.status, "completed");
  const report = await Report.findOne({ userId: "user_a" }).lean();
  assert.ok(report);
  assert.equal(report.emailedAt, undefined, "claim released so a later send can retry");
});

test("the trust score comes from stored integrity events", async () => {
  const { runReportPipeline } = await pipeline();
  const { insertEvents } = await import("@/modules/integrity/repo");
  const start = await gradingSession();
  await insertEvents("user_a", start.sessionId, [{ type: "tab_hidden" }, { type: "paste" }]);
  await runReportPipeline(start, noSleep);
  assert.equal((await Report.findOne({ userId: "user_a" }).lean())!.trustScore, 100 - 15 - 10);
});

test("markReportFailed changes only a grading session", async () => {
  const { markReportFailed } = await steps();
  const start = await gradingSession();
  await markReportFailed(start);
  assert.equal((await InterviewSession.findById(start.sessionId).lean())!.status, "report_failed");
  const done = await seedSession("user_a", { status: "completed" });
  await markReportFailed({ userId: "user_a", sessionId: String(done._id) });
  assert.equal((await InterviewSession.findById(done._id).lean())!.status, "completed");
});
