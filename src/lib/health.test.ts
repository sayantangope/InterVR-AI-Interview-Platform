import assert from "node:assert/strict";
import { test } from "node:test";
import { checkHealth } from "./health";

test("ok when the ping succeeds", async () => {
  assert.deepEqual(await checkHealth(async () => ({ ok: 1 })), { status: "ok", checks: { mongodb: "up" } });
});

test("degraded when the ping throws, without leaking the error", async () => {
  const report = await checkHealth(async () => {
    throw new Error("mongodb://user:secret@host failed");
  });
  assert.deepEqual(report, { status: "degraded", checks: { mongodb: "down" } });
  assert.ok(!JSON.stringify(report).includes("secret"));
});

test("degraded when the ping hangs past the timeout", async () => {
  const report = await checkHealth(() => new Promise(() => {}), 20);
  assert.equal(report.status, "degraded");
});
