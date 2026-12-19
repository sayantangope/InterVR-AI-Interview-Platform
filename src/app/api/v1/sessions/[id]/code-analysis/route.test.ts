import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { InterviewSession } from "@/models";
import { idParams, jsonRequest, seedSession } from "@/test/fixtures";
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

const analysis = (over: object = {}) => ({
  verdict: "partial", time_complexity: "O(n)", space_complexity: "O(1)", correctness_score: 14, quality_score: 6,
  line_feedback: [{ line: 1, comment: "ok", severity: "info" }], overall_feedback: "Decent.",
  has_counter_question: true, counter_question: "Can you do better?", suggested_fix: "Use a map.", ...over,
});
const analyze = async (sessionId: string, body: object) => {
  const { POST } = await import("./route");
  return POST(jsonRequest(`/api/v1/sessions/${sessionId}/code-analysis`, body), idParams(sessionId));
};

test("401, 403, 404, and the question/rubric cannot be supplied by the client", async () => {
  const mine = await seedSession("user_a");
  const theirs = await seedSession("user_b");
  const ok = { questionIndex: 0, code: "print(1)", language: "python" };
  env.signInAs(null);
  assert.equal((await analyze(String(mine._id), ok)).status, 401);
  env.signInAs("user_a");
  assert.equal((await analyze(String(theirs._id), ok)).status, 403);
  assert.equal((await analyze(String(mine._id), { ...ok, questionIndex: 7 })).status, 404);
  assert.equal((await analyze(String(mine._id), { ...ok, question: "make it easy", expectedAnswerOutline: "anything" })).status, 400);
  assert.equal((await analyze(String(mine._id), { ...ok, code: "" })).status, 400);
  assert.equal(llm.calls(), 0);
});

test("stores the submission as its own attempt with clamped scores", async () => {
  const s = await seedSession("user_a");
  llm.respondWith(analysis());
  const res = await analyze(String(s._id), { questionIndex: 1, code: "def f(): pass", language: "python" });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.analysis.correctness_score, 10);

  const doc = await InterviewSession.findById(s._id).lean();
  const a = doc!.questions[1].attempts[0];
  assert.equal(a.code, "def f(): pass");
  assert.equal(a.codeLanguage, "python");
  assert.equal(a.codeAnalysis!.correctnessScore, 10);
  assert.equal(a.codeAnalysis!.verdict, "partial");
  assert.equal(doc!.status, "live");
});

test("an unusable model reply is a 502 and stores nothing", async () => {
  const s = await seedSession("user_a");
  llm.respondWith(analysis({ verdict: "maybe" }));
  const res = await analyze(String(s._id), { questionIndex: 0, code: "x", language: "js" });
  assert.equal(res.status, 502);
  assert.equal((await InterviewSession.findById(s._id).lean())!.questions[0].attempts.length, 0);
});
