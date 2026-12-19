import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Types } from "mongoose";
import { InterviewSession } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import {
  addAttempt,
  claimForReport,
  countOpenSessions,
  createSession,
  getSession,
  setCodeAnalysis,
  setGrading,
  setQuestions,
  transitionStatus,
} from "./repo";

const U1 = "user_one";
const U2 = "user_two";
const input = {
  topic: "React",
  difficulty: "Medium",
  duration: "Short (15m)",
  tone: "Friendly",
  interviewer: "male" as const,
};
const q = (text: string) => ({ text, expectedOutline: "o" });
const attempt = (n: number, key: string) => ({
  attempt: n,
  transcript: "answer",
  idempotencyKey: key,
  createdAt: new Date(),
});
const grading = {
  accuracy: 8,
  depth: 7,
  communication: 9,
  overall: 8,
  feedback: "good",
  needsFollowup: false,
};

async function readySession(userId = U1) {
  const s = await createSession(userId, input);
  const id = String(s._id);
  assert.equal(await transitionStatus(userId, id, ["pending"], "generating"), true);
  assert.equal(await setQuestions(userId, id, [q("Q1"), q("Q2")]), true);
  return id;
}

before(startTestDb);
beforeEach(clearTestDb);
after(stopTestDb);

test("sessions start as pending with no questions", async () => {
  const s = await createSession(U1, input);
  assert.equal(s.status, "pending");
  assert.equal(s.questions.length, 0);
});

test("a session is invisible to other users", async () => {
  const s = await createSession(U1, input);
  assert.equal(await getSession(U2, String(s._id)), null);
  assert.ok(await getSession(U1, String(s._id)));
});

test("malformed or operator ids are rejected, never queried", async () => {
  await assert.rejects(async () => getSession(U1, "not-an-id"));
  await assert.rejects(async () => getSession(U1, { $ne: null } as never));
});

test("generation only starts from pending or failed (P16)", async () => {
  const id = await readySession();
  assert.equal(await transitionStatus(U1, id, ["pending", "failed"], "generating"), false);
  assert.equal(await transitionStatus(U2, id, ["ready"], "live"), false);
  assert.equal(await transitionStatus(U1, id, ["ready"], "live"), true);
});

test("addAttempt appends atomically and is idempotent", async () => {
  const id = await readySession();
  assert.equal(await addAttempt(id, U1, 1, attempt(1, "k1")), true);
  assert.equal(await addAttempt(id, U1, 1, attempt(1, "k1")), false);
  const s = await getSession(U1, id);
  assert.equal(s!.questions[1].attempts.length, 1);
  assert.equal(s!.questions[0].attempts.length, 0);
});

test("concurrent attempts on different questions are both kept (P8)", async () => {
  const id = await readySession();
  const results = await Promise.all([
    addAttempt(id, U1, 0, attempt(1, "a")),
    addAttempt(id, U1, 1, attempt(1, "b")),
  ]);
  assert.deepEqual(results, [true, true]);
  const s = await getSession(U1, id);
  assert.equal(s!.questions[0].attempts.length, 1);
  assert.equal(s!.questions[1].attempts.length, 1);
});

test("addAttempt by a non-owner changes nothing", async () => {
  const id = await readySession();
  assert.equal(await addAttempt(id, U2, 0, attempt(1, "x")), false);
});

test("setGrading and setCodeAnalysis target one attempt only", async () => {
  const id = await readySession();
  await addAttempt(id, U1, 0, attempt(1, "a"));
  await addAttempt(id, U1, 0, attempt(2, "b"));
  assert.equal(await setGrading(id, U1, 0, 2, grading), true);
  assert.equal(await setCodeAnalysis(id, U1, 0, 1, { verdict: "pass", correctnessScore: 9 }), true);
  const s = await getSession(U1, id);
  const [a1, a2] = s!.questions[0].attempts;
  assert.equal(a1.grading, undefined);
  assert.equal(a2.grading?.overall, 8);
  assert.equal(a1.codeAnalysis?.verdict, "pass");
});

test("out-of-range scores fail validation", async () => {
  const id = await readySession();
  await addAttempt(id, U1, 0, attempt(1, "a"));
  await assert.rejects(() => setGrading(id, U1, 0, 1, { ...grading, overall: 11 }));
});

const statusOf = async (id: string) => (await InterviewSession.findById(id).lean())!.status;
const backdate = (id: string, minutes: number) =>
  InterviewSession.collection.updateOne(
    { _id: new Types.ObjectId(id) },
    { $set: { updatedAt: new Date(Date.now() - minutes * 60_000) } },
  );

test("claimForReport stores completedAt together with 'grading' (P6)", async () => {
  const id = await readySession();
  const at = new Date("2026-01-02T03:04:05Z");
  assert.equal(await claimForReport(U1, id, at), true);
  const doc = (await InterviewSession.findById(id).lean())!;
  assert.equal(doc.status, "grading");
  assert.equal(doc.completedAt!.getTime(), at.getTime());
});

test("claimForReport: a fresh 'grading' session is refused, a stale one is reclaimed", async () => {
  const id = await readySession();
  assert.equal(await claimForReport(U1, id, new Date()), true);
  assert.equal(await claimForReport(U1, id, new Date()), false, "second claim while grading");
  await backdate(id, 10);
  assert.equal(await claimForReport(U1, id, new Date()), true, "stale grading is taken over");
  assert.equal(await statusOf(id), "grading");
});

test("claimForReport: report_failed may retry; completed, pending and other owners may not", async () => {
  const id = await readySession();
  await InterviewSession.updateOne({ _id: id }, { $set: { status: "report_failed" } });
  assert.equal(await claimForReport(U1, id, new Date()), true);

  await InterviewSession.updateOne({ _id: id }, { $set: { status: "completed" } });
  assert.equal(await claimForReport(U1, id, new Date()), false);
  assert.equal(await statusOf(id), "completed");

  const pending = String((await createSession(U1, input))._id);
  assert.equal(await claimForReport(U1, pending, new Date()), false);

  const mine = await readySession(U1);
  assert.equal(await claimForReport(U2, mine, new Date()), false);
  assert.equal(await statusOf(mine), "ready");
});

test("countOpenSessions counts only this user's open, recently touched interviews", async () => {
  const since = new Date(Date.now() - 2 * 3_600_000);
  const open = await createSession(U1, input); // pending
  const live = await createSession(U1, input);
  await transitionStatus(U1, String(live._id), ["pending"], "live");
  const done = await createSession(U1, input);
  await InterviewSession.updateOne({ _id: done._id }, { $set: { status: "completed" } });
  const failed = await createSession(U1, input);
  await InterviewSession.updateOne({ _id: failed._id }, { $set: { status: "failed" } });
  const stale = await createSession(U1, input);
  await InterviewSession.collection.updateOne({ _id: stale._id }, { $set: { updatedAt: new Date(since.getTime() - 60_000) } });
  await createSession(U2, input);

  assert.equal(await countOpenSessions(U1, since), 2);
  assert.equal(await countOpenSessions(U2, since), 1);
  assert.ok(open && live);
});

test("createSession can use a pre-made id", async () => {
  const id = String(new Types.ObjectId());
  assert.equal(String((await createSession(U1, input, id))._id), id);
});
