import assert from "node:assert/strict";
import { test } from "node:test";
import { suggestDifficulty } from "./practice";

test("keeps the level at 5/10 or better, goes one easier below it", () => {
  assert.equal(suggestDifficulty("Hard (Senior)", 7.5), "Hard (Senior)");
  assert.equal(suggestDifficulty("Hard (Senior)", 5), "Hard (Senior)");
  assert.equal(suggestDifficulty("Hard (Senior)", 4.9), "Medium (Junior/Mid)");
  assert.equal(suggestDifficulty("Medium (Junior/Mid)", 3), "Easy (Intern)");
});

test("never goes below Easy, and unknown values fall back to Medium", () => {
  assert.equal(suggestDifficulty("Easy (Intern)", 1), "Easy (Intern)");
  assert.equal(suggestDifficulty("Expert", 9), "Medium (Junior/Mid)");
  assert.equal(suggestDifficulty(undefined, 2), "Medium (Junior/Mid)");
  assert.equal(suggestDifficulty(null, 2), "Medium (Junior/Mid)");
});
