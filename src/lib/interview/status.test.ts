import assert from "node:assert/strict";
import { test } from "node:test";
import { SESSION_STATUSES } from "@/models/session-status";
import { canResume, normalizeStatus, STATUS_BADGE } from "./status";

test("every lifecycle status has a badge and passes through unchanged", () => {
  for (const status of SESSION_STATUSES) {
    assert.equal(normalizeStatus(status), status);
    assert.ok(STATUS_BADGE[status].label);
  }
  assert.deepEqual(Object.keys(STATUS_BADGE).sort(), [...SESSION_STATUSES].sort());
});

test("old status values map onto the lifecycle; unknown ones become pending (P28)", () => {
  assert.equal(normalizeStatus("in_progress"), "live");
  assert.equal(normalizeStatus("active"), "live");
  assert.equal(normalizeStatus("generated"), "ready");
  assert.equal(normalizeStatus("error"), "failed");
  assert.equal(normalizeStatus("something-else"), "pending");
  assert.equal(normalizeStatus(undefined), "pending");
  assert.equal(normalizeStatus(42), "pending");
});

test("only ready, live, grading and report_failed sessions can be resumed", () => {
  const resumable = SESSION_STATUSES.filter(canResume);
  assert.deepEqual([...resumable].sort(), ["grading", "live", "ready", "report_failed"]);
});
