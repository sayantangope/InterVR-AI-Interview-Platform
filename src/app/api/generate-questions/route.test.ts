import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { InterviewSession } from "@/models";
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

const generated = (n: number) => ({
  questions: Array.from({ length: n }, (_, i) => ({
    id: i + 1, question: `Generated ${i + 1}?`, category: "practical", difficulty: "medium",
    expected_answer_outline: "outline", follow_up_hint: "hint",
  })),
});
const call = async (sessionId: string, extra: object = {}) => {
  const { POST } = await import("./route");
  return POST(jsonRequest("/api/generate-questions", { sessionId, ...extra }));
};

test("401 signed out, 403 for another user's session, 404 unknown, 400 bad body", async () => {
  const s = await seedSession("user_b", { status: "pending", questions: 0 });
  env.signInAs(null);
  assert.equal((await call(String(s._id))).status, 401);
  env.signInAs("user_a");
  assert.equal((await call(String(s._id))).status, 403);
  assert.equal((await call("507f1f77bcf86cd799439011")).status, 404);
  assert.equal((await call(String(s._id), { userId: "user_b" })).status, 400);
});

test("a pending session gets its questions stored and becomes ready", async () => {
  const s = await seedSession("user_a", { status: "pending", questions: 0 });
  llm.respondWith(generated(7)); // more than asked for: capped at 5 for a 15 minute interview
  const res = await call(String(s._id));
  assert.equal(res.status, 200);
  const doc = await InterviewSession.findById(s._id).lean();
  assert.equal(doc!.status, "ready");
  assert.equal(doc!.questions.length, 5);
  assert.equal(doc!.questions[0].text, "Generated 1?");
  assert.equal(doc!.questions[0].expectedOutline, "outline");
});

test("re-running on a ready or graded session is refused and changes nothing (P16)", async () => {
  const s = await seedSession("user_a", { status: "completed", questions: 2 });
  llm.respondWith(generated(5));
  const before = llm.calls();
  const res = await call(String(s._id));
  assert.equal(res.status, 409);
  assert.equal(llm.calls(), before, "the model must not be called");
  const doc = await InterviewSession.findById(s._id).lean();
  assert.equal(doc!.questions[0].text, "Question 1?");
  assert.equal(doc!.status, "completed");
});

test("a provider failure marks the session failed, hides details, and can be retried", async () => {
  const s = await seedSession("user_a", { status: "pending", questions: 0 });
  llm.fail();
  const res = await call(String(s._id));
  assert.equal(res.status, 500);
  assert.ok(!JSON.stringify(await res.json()).includes("provider down"));
  assert.equal((await InterviewSession.findById(s._id).lean())!.status, "failed");

  llm.respondWith(generated(5));
  assert.equal((await call(String(s._id))).status, 200);
  assert.equal((await InterviewSession.findById(s._id).lean())!.status, "ready");
});

test("unusable model output (wrong shape) fails cleanly instead of storing garbage", async () => {
  const s = await seedSession("user_a", { status: "pending", questions: 0 });
  llm.respondWith({ questions: [{ nope: true }] });
  assert.equal((await call(String(s._id))).status, 502);
  const doc = await InterviewSession.findById(s._id).lean();
  assert.equal(doc!.status, "failed");
  assert.equal(doc!.questions.length, 0);
});
