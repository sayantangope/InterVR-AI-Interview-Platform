import assert from "node:assert/strict";
import { test } from "node:test";
import { buildBreakdown, isAnswered } from "./breakdown";

const grading = { accuracy: 8, depth: 7, communication: 9, overall: 8, feedback: "Good", needsFollowup: false };

test("builds the report breakdown from stored attempts, skipping unanswered questions", () => {
  const out = buildBreakdown([
    { position: 1, text: "Q2", attempts: [] },
    {
      position: 0, text: "Q1",
      attempts: [
        { attempt: 1, transcript: "first", grading, idempotencyKey: "a" },
        { attempt: 2, transcript: "follow-up answer", grading: { ...grading, accuracy: 5, feedback: "OK" }, idempotencyKey: "b" },
        { attempt: 3, transcript: "", code: "print(1)", codeLanguage: "python", idempotencyKey: "c",
          codeAnalysis: { verdict: "pass", timeComplexity: "O(1)", spaceComplexity: "O(1)", correctnessScore: 9, qualityScore: 8, feedback: "Nice" } },
      ],
    },
  ] as never);
  assert.equal(out.length, 1);
  assert.equal(out[0].question, "Q1");
  assert.equal(out[0].answer_transcript, "follow-up answer");
  assert.deepEqual(out[0].score, { accuracy: 5, depth: 7, communication: 9 });
  assert.equal(out[0].feedback, "OK");
  assert.equal(out[0].code_submission, "print(1)");
  assert.equal(out[0].code_analysis!.overall_feedback, "Nice");
});

test("a code-only or text-only question counts as answered; an empty one does not", () => {
  assert.ok(isAnswered({ attempts: [{ transcript: "", code: "x" }] } as never));
  assert.ok(isAnswered({ attempts: [{ transcript: "hi" }] } as never));
  assert.ok(!isAnswered({ attempts: [{ transcript: "  " }] } as never));
  assert.ok(!isAnswered({ attempts: [] } as never));
});
