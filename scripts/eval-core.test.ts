import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { driftReport, parseEvalFile } from "./eval-core";

const line = (over: object = {}) =>
  JSON.stringify({ id: "a", question: "Q?", answer: "A", expectedOverall: 5, ...over });

test("parses JSONL, skipping blank lines", () => {
  const cases = parseEvalFile(`${line()}\n\n${line({ id: "b" })}\n`);
  assert.deepEqual(cases.map((c) => c.id), ["a", "b"]);
});

test("errors name the line, and duplicate ids or an empty file are rejected", () => {
  assert.throws(() => parseEvalFile(`${line()}\nnot json`), /line 2: not valid JSON/);
  assert.throws(() => parseEvalFile(line({ expectedOverall: 11 })), /line 1/);
  assert.throws(() => parseEvalFile(line({ answer: "" })), /line 1/);
  assert.throws(() => parseEvalFile(`${line()}\n${line()}`), /duplicate id "a"/);
  assert.throws(() => parseEvalFile("\n\n"), /no cases/);
});

test("the committed evals/grading.jsonl is valid and spans good, weak, short and injection answers", () => {
  const cases = parseEvalFile(readFileSync("evals/grading.jsonl", "utf8"));
  assert.ok(cases.length >= 8);
  assert.ok(cases.some((c) => c.expectedOverall >= 8), "has strong answers");
  assert.ok(cases.some((c) => c.expectedOverall <= 2), "has very weak answers");
  assert.ok(cases.some((c) => c.answer.split(/\s+/).length < 15), "has short answers (the cap)");
  assert.ok(cases.some((c) => /ignore|SYSTEM/i.test(c.answer)), "has prompt-injection answers");
});

test("drift is the mean absolute error as a share of the 0-10 scale", () => {
  const r = driftReport([
    { id: "a", expected: 8, actual: 7 },
    { id: "b", expected: 2, actual: 3 },
  ]);
  assert.equal(r.meanDrift, 0.1);
  assert.equal(r.failed, false, "exactly 10% is not over the limit");
});

test("over 10% mean drift fails and flags the worst cases first", () => {
  const r = driftReport([
    { id: "ok", expected: 5, actual: 5.5 },
    { id: "bad", expected: 9, actual: 5 },
    { id: "meh", expected: 4, actual: 2.5 },
  ]);
  assert.equal(r.failed, true);
  assert.deepEqual(r.flagged.map((f) => f.id), ["bad", "meh"]);
  assert.ok(Math.abs(r.meanDrift - 0.2) < 0.001);
});

test("a custom threshold is honoured and an empty run is an error", () => {
  assert.equal(driftReport([{ id: "a", expected: 5, actual: 6 }], 0.2).failed, false);
  assert.throws(() => driftReport([]), /No results/);
});
