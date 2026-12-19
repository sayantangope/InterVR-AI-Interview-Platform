import assert from "node:assert/strict";
import { test } from "node:test";
import { stubServerOnly } from "@/test/stub-server-only";
import type { Grading } from "./schemas";

stubServerOnly();
const load = () => import("./rules");

const base: Grading = {
  accuracy_score: 9,
  depth_score: 8,
  communication_score: 9,
  confidence_score: 7,
  overall_score: 9,
  feedback: "Great",
  needs_followup: false,
  is_complete: true,
};
const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");

test("wordCount ignores extra whitespace", async () => {
  const { wordCount } = await load();
  assert.equal(wordCount(""), 0);
  assert.equal(wordCount("  one   two\nthree\t"), 3);
});

test("answers under 15 words are capped at 3 overall; 15 words is not capped", async () => {
  const { applyGradingRules } = await load();
  assert.equal(applyGradingRules(base, "I do not know").overall_score, 3);
  assert.equal(applyGradingRules(base, words(14)).overall_score, 3);
  assert.equal(applyGradingRules(base, words(15)).overall_score, 9);
});

test("the cap never raises a score that is already lower", async () => {
  const { applyGradingRules } = await load();
  assert.equal(applyGradingRules({ ...base, overall_score: 1 }, "no").overall_score, 1);
});

test("only the overall score is capped; the other scores are kept (and clamped)", async () => {
  const { applyGradingRules } = await load();
  const out = applyGradingRules({ ...base, accuracy_score: 12, depth_score: -1 }, "short");
  assert.equal(out.accuracy_score, 10);
  assert.equal(out.depth_score, 0);
  assert.equal(out.communication_score, 9);
  assert.equal(out.confidence_score, 7);
});

test("it does not mutate its input", async () => {
  const { applyGradingRules } = await load();
  const input = { ...base };
  applyGradingRules(input, "short");
  assert.equal(input.overall_score, 9);
});
