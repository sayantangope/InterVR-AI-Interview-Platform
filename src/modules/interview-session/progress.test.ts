import assert from "node:assert/strict";
import { test } from "node:test";
import { resumeProgress } from "./progress";

const graded = (overall: number) => ({ grading: { overall } });

test("nothing answered starts at the first question", () => {
  assert.deepEqual(resumeProgress([{ position: 0, attempts: [] }, { position: 1 }]), {
    nextIndex: 0, answeredCount: 0, scoreSum: 0,
  });
});

test("continues after the last answered question and totals the scores", () => {
  const out = resumeProgress([
    { position: 0, attempts: [graded(8)] },
    { position: 1, attempts: [graded(6)] },
    { position: 2, attempts: [] },
  ]);
  assert.deepEqual(out, { nextIndex: 2, answeredCount: 2, scoreSum: 140 });
});

test("an ungraded attempt (grading failed or in flight) is asked again", () => {
  const out = resumeProgress([
    { position: 0, attempts: [graded(9)] },
    { position: 1, attempts: [{ grading: null }] },
  ]);
  assert.equal(out.nextIndex, 1);
  assert.equal(out.answeredCount, 1);
});

test("follow-up attempts count as answers but do not move the question forward twice", () => {
  const out = resumeProgress([
    { position: 0, attempts: [graded(5), graded(7)] },
    { position: 1, attempts: [] },
  ]);
  assert.deepEqual(out, { nextIndex: 1, answeredCount: 2, scoreSum: 120 });
});

test("a gap resumes after the highest answered position; all answered points past the end", () => {
  assert.equal(resumeProgress([{ position: 0, attempts: [] }, { position: 1, attempts: [graded(4)] }]).nextIndex, 2);
  assert.equal(resumeProgress([{ position: 0, attempts: [graded(4)] }, { position: 1, attempts: [graded(4)] }]).nextIndex, 2);
});
