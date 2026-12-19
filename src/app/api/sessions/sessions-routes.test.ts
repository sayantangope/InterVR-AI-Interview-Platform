import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { InterviewSession, Report } from "@/models";
import { addAttempt, createSession, setGrading, setQuestions, transitionStatus } from "@/modules/interview-session/repo";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
});
after(stopTestDb);

const body = { topics: ["React"], difficulty: "Easy (Intern)", duration: "Short (15m)", tone: "Casual", interviewer: "male" };
const post = (b: unknown) =>
  new NextRequest("http://localhost/api/sessions", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b),
  });
const mk = (userId: string) =>
  createSession(userId, { topic: "T", difficulty: "Easy (Intern)", duration: "Short (15m)", tone: "Casual", interviewer: "male" });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

test("POST /api/sessions: 401 signed out; creates a pending, empty session for the caller", async () => {
  const { POST } = await import("./route");
  env.signInAs(null);
  assert.equal((await POST(post(body))).status, 401);

  env.signInAs("user_a");
  const res = await POST(post(body));
  assert.equal(res.status, 201);
  const { sessionId } = await res.json();
  const doc = await InterviewSession.findById(sessionId).lean();
  assert.equal(doc!.userId, "user_a");
  assert.equal(doc!.status, "pending");
  assert.equal(doc!.questions.length, 0);
});

test("POST /api/sessions: a client cannot choose status, questions or userId (P15)", async () => {
  const { POST } = await import("./route");
  for (const extra of [{ status: "completed" }, { questions: [{ text: "x" }] }, { userId: "user_b" }]) {
    assert.equal((await POST(post({ ...body, ...extra }))).status, 400);
  }
  assert.equal(await InterviewSession.countDocuments({}), 0);
});

test("GET /api/sessions lists only the caller's sessions with their report score", async () => {
  const mine = await mk("user_a");
  await mk("user_b");
  await Report.create({ sessionId: mine._id, userId: "user_a", overallScore: 77, recommendation: "Hire", summary: "ok" });
  const { GET } = await import("./route");
  const { sessions } = await (await GET()).json();
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].id, String(mine._id));
  assert.deepEqual(sessions[0].reports.map((r: { overall_score: number }) => r.overall_score), [77]);
});

test("GET /api/sessions/[id]: 401, 404, 403 and the owner's view", async () => {
  const { GET } = await import("./[id]/route");
  const mine = await mk("user_a");
  const theirs = await mk("user_b");
  const req = new Request("http://localhost/x");

  env.signInAs(null);
  assert.equal((await GET(req, ctx(String(mine._id)))).status, 401);
  env.signInAs("user_a");
  assert.equal((await GET(req, ctx("nope"))).status, 404);
  assert.equal((await GET(req, ctx(String(new (await import("mongoose")).Types.ObjectId())))).status, 404);
  assert.equal((await GET(req, ctx(String(theirs._id)))).status, 403);
  const ok = await GET(req, ctx(String(mine._id)));
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).session.id, String(mine._id));
});

test("GET /api/sessions/[id] tells the room where to resume and links the finished report", async () => {
  const { GET } = await import("./[id]/route");
  const s = await mk("user_a");
  const id = String(s._id);
  await transitionStatus("user_a", id, ["pending"], "generating");
  await setQuestions("user_a", id, [{ text: "Q1?", expectedOutline: "SECRET" }, { text: "Q2?" }, { text: "Q3?" }]);
  await addAttempt(id, "user_a", 0, { attempt: 1, transcript: "PRIVATE-ANSWER", idempotencyKey: "k1" });
  await setGrading(id, "user_a", 0, 1, { accuracy: 8, depth: 8, communication: 8, overall: 8, feedback: "PRIVATE-FEEDBACK" });
  await transitionStatus("user_a", id, ["generating", "ready"], "live");

  const req = new Request("http://localhost/x");
  const resumed = await (await GET(req, ctx(id))).json();
  assert.equal(resumed.session.status, "live");
  assert.deepEqual(resumed.session.progress, { nextIndex: 1, answeredCount: 1, scoreSum: 80 });
  assert.equal(resumed.session.reportId, null);
  assert.ok(!JSON.stringify(resumed).includes("PRIVATE") && !JSON.stringify(resumed).includes("SECRET"));

  const report = await Report.create({ sessionId: s._id, userId: "user_a", overallScore: 70, recommendation: "Hire", summary: "ok" });
  assert.equal((await (await GET(req, ctx(id))).json()).session.reportId, String(report._id));
});
