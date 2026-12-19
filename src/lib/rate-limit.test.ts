import assert from "node:assert/strict";
import { test } from "node:test";
import { AppError } from "./errors";
import { applyRateLimit, type Limiter, type LimitResult } from "./rate-limit.core";

const fixed = (result: LimitResult | Error): Limiter => ({
  limit: async () => {
    if (result instanceof Error) throw result;
    return result;
  },
});

test("does nothing, and never touches the limiter, when limits are off", async () => {
  await applyRateLimit("grade", "user_1", {
    enabled: false,
    limiterFor: () => assert.fail("limiter must not be built"),
  });
});

test("lets a request through while the user is under the limit", async () => {
  const keys: string[] = [];
  await applyRateLimit("tts", "user_1", {
    enabled: true,
    limiterFor: () => ({ limit: async (k) => (keys.push(k), { success: true, reset: 0 }) }),
  });
  assert.deepEqual(keys, ["tts:user_1"]);
});

test("over the limit: a retryable 429 that says how long to wait", async () => {
  await assert.rejects(
    applyRateLimit("grade", "user_1", {
      enabled: true,
      limiterFor: () => fixed({ success: false, reset: 10_500 }),
      now: () => 1_000,
    }),
    (err) =>
      err instanceof AppError &&
      err.status === 429 &&
      err.code === "rate_limited" &&
      err.retryable &&
      err.retryAfterSeconds === 10,
  );
});

test("fails open and reports when the limiter errors", async () => {
  const failed: string[] = [];
  await applyRateLimit("grade", "user_1", {
    enabled: true,
    limiterFor: () => fixed(new Error("upstash down")),
    onLimiterError: (b) => failed.push(b),
  });
  assert.deepEqual(failed, ["grade"]);
});
