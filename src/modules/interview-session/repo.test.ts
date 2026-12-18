import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import {
  addAttempt,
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
