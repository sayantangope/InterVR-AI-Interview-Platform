import assert from "node:assert/strict";
import { test } from "node:test";
import { createSessionSchema, questionCountFor } from "./schemas";
import { toClientSession, toClientSessionListItem } from "./serializers";

test("toClientSession orders questions, numbers them from 1 and hides rubrics and answers", () => {
  const out = toClientSession({
    _id: "abc", topic: "React", difficulty: "Hard (Senior)", duration: "Short (15m)", tone: "Strict",
    interviewer: "female", status: "ready",
    questions: [
      { position: 1, text: "Second?", category: "practical", difficulty: "hard", expectedOutline: "SECRET", attempts: [{ transcript: "mine" }] },
      { position: 0, text: "First?", category: undefined, difficulty: undefined },
    ] as never,
  });
  assert.deepEqual(out.questions, [
    { id: 1, question: "First?", category: "conceptual", difficulty: "medium" },
    { id: 2, question: "Second?", category: "practical", difficulty: "hard" },
  ]);
  const json = JSON.stringify(out);
  assert.ok(!json.includes("SECRET") && !json.includes("mine") && !json.includes("userId"));
});

test("toClientSession says whether a JD was given but never returns its text", () => {
  const base = {
    _id: "abc", topic: "React", difficulty: "Hard (Senior)", duration: "Short (15m)", tone: "Strict",
    interviewer: "male", status: "ready", questions: [],
  } as const;
  const withJd = toClientSession({ ...base, jdText: "TOP SECRET JD" } as never);
  assert.equal(withJd.hasJd, true);
  assert.ok(!JSON.stringify(withJd).includes("TOP SECRET JD"));
  assert.equal(toClientSession({ ...base } as never).hasJd, false);
});

test("list item carries the report score the dashboard reads", () => {
  const created = new Date("2026-12-01T10:00:00Z");
  const withReport = toClientSessionListItem(
    { _id: "s1", topic: "T", tone: "Casual", status: "completed", createdAt: created },
    { _id: "r1", overallScore: 82 },
  );
  assert.deepEqual(withReport.reports, [{ id: "r1", overall_score: 82 }]);
  assert.equal(withReport.created_at, created.toISOString());
  assert.deepEqual(
    toClientSessionListItem({ _id: "s2", topic: "T", tone: "Casual", status: "ready", createdAt: created }, null).reports,
    [],
  );
});

test("createSessionSchema accepts only known options and rejects server-owned fields", () => {
  const ok = { topics: ["React", "SQL"], difficulty: "Hard (Senior)", duration: "Long (45m)", tone: "Friendly", interviewer: "male" };
  assert.ok(createSessionSchema.safeParse(ok).success);
  for (const extra of [{ status: "completed" }, { questions: [] }, { userId: "user_x" }]) {
    assert.ok(!createSessionSchema.safeParse({ ...ok, ...extra }).success);
  }
  assert.ok(!createSessionSchema.safeParse({ ...ok, topics: [] }).success);
  assert.ok(!createSessionSchema.safeParse({ ...ok, duration: "Forever" }).success);
  assert.equal(questionCountFor("Short (15m)"), 5);
  assert.equal(questionCountFor("Medium (30m)"), 10);
  assert.equal(questionCountFor("Long (45m)"), 15);
});

test("toClientSession tells the room where to resume without sending any grade or answer", () => {
  const out = toClientSession(
    {
      _id: "abc", topic: "React", difficulty: "Medium", duration: "Short (15m)", tone: "Casual",
      interviewer: "male", status: "live",
      questions: [
        { position: 0, text: "A?", attempts: [{ transcript: "PRIVATE-ANSWER", grading: { overall: 8, feedback: "PRIVATE-FEEDBACK" } }] },
        { position: 1, text: "B?", attempts: [] },
      ] as never,
    },
    "report1",
  );
  assert.deepEqual(out.progress, { nextIndex: 1, answeredCount: 1, scoreSum: 80 });
  assert.equal(out.reportId, "report1");
  const json = JSON.stringify(out);
  assert.ok(!json.includes("PRIVATE"));
  assert.equal(toClientSession({ _id: "x", topic: "T", difficulty: "d", duration: "d", tone: "t", interviewer: "male", status: "ready", questions: [] }).reportId, null);
});
