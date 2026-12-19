import assert from "node:assert/strict";
import test from "node:test";
import { trustScoreFrom } from "./trust";

test("no signals is a perfect trust score", () => {
  assert.equal(trustScoreFrom({ tabSwitches: 0, blurs: 0, pastes: 0, gazeFlags: 0 }), 100);
});

test("each signal costs points", () => {
  assert.equal(trustScoreFrom({ tabSwitches: 1, blurs: 2, pastes: 1, gazeFlags: 5 }), 100 - 15 - 10 - 10 - 10);
});

test("the score never goes below 0", () => {
  assert.equal(trustScoreFrom({ tabSwitches: 50, blurs: 0, pastes: 0, gazeFlags: 0 }), 0);
});
