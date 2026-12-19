import assert from "node:assert/strict";
import { test } from "node:test";
import { stubServerOnly } from "@/test/stub-server-only";

stubServerOnly();
const load = () => import("./retry");
const http = (statusCode: number) => Object.assign(new Error("x"), { statusCode });
const noSleep = { sleep: async () => {}, random: () => 0.5 };

test("only 5xx, 408, 429 and retryable network failures are transient", async () => {
  const { isTransientProviderError } = await load();
  for (const code of [500, 502, 503, 504, 408, 429]) assert.equal(isTransientProviderError(http(code)), true, String(code));
  for (const code of [400, 401, 403, 404, 409]) assert.equal(isTransientProviderError(http(code)), false, String(code));
  assert.equal(isTransientProviderError(new Error("no status")), false);
  // A network failure: the SDK's APICallError has no status but is marked retryable.
  const net = (retryable: boolean) => Object.assign(new Error("fetch failed"), { name: "AI_APICallError", isRetryable: retryable });
  assert.equal(isTransientProviderError(net(true)), true);
  assert.equal(isTransientProviderError(net(false)), false);
  assert.equal(isTransientProviderError(Object.assign(new Error("t"), { name: "TimeoutError" })), false);
  assert.equal(isTransientProviderError(null), false);
});

test("backoff doubles per attempt, is jittered between half and full, and is capped", async () => {
  const { backoffDelay } = await load();
  assert.equal(backoffDelay(0, 1000, 8000, () => 0), 500);
  assert.equal(backoffDelay(0, 1000, 8000, () => 1), 1000);
  assert.equal(backoffDelay(1, 1000, 8000, () => 1), 2000);
  assert.equal(backoffDelay(2, 1000, 8000, () => 1), 4000);
  assert.equal(backoffDelay(10, 1000, 8000, () => 1), 8000);
});

test("retries a 503 and returns the later success, sleeping with growing delays", async () => {
  const { withRetry } = await load();
  const waits: number[] = [];
  let calls = 0;
  const out = await withRetry(
    async () => {
      if (++calls < 3) throw http(503);
      return "ok";
    },
    { retries: 2, random: () => 1, sleep: async (ms) => void waits.push(ms) },
  );
  assert.equal(out, "ok");
  assert.equal(calls, 3);
  assert.deepEqual(waits, [1000, 2000]);
});

test("gives up after `retries` extra attempts and throws the last error", async () => {
  const { withRetry } = await load();
  let calls = 0;
  const err = http(500);
  await assert.rejects(
    withRetry(async () => {
      calls++;
      throw err;
    }, { retries: 2, ...noSleep }),
    (e) => e === err,
  );
  assert.equal(calls, 3);
});

test("retries: 0 and non-retryable errors fail on the first attempt", async () => {
  const { withRetry } = await load();
  let calls = 0;
  await assert.rejects(withRetry(async () => (calls++, Promise.reject(http(503))), { retries: 0, ...noSleep }));
  assert.equal(calls, 1);
  calls = 0;
  await assert.rejects(withRetry(async () => (calls++, Promise.reject(http(400))), { retries: 2, ...noSleep }));
  assert.equal(calls, 1);
});

test("a cancelled request is not retried", async () => {
  const { withRetry } = await load();
  const ctrl = new AbortController();
  let calls = 0;
  await assert.rejects(
    withRetry(async () => {
      calls++;
      ctrl.abort();
      throw http(503);
    }, { retries: 2, signal: ctrl.signal, ...noSleep }),
  );
  assert.equal(calls, 1);
});

test("the default sleep stops waiting when the request is aborted", async () => {
  const { withRetry } = await load();
  const ctrl = new AbortController();
  const started = performance.now();
  const run = withRetry(async () => Promise.reject(http(503)), { retries: 2, baseDelayMs: 60_000, signal: ctrl.signal });
  setTimeout(() => ctrl.abort(new Error("cancelled")), 20);
  await assert.rejects(run, /cancelled/);
  assert.ok(performance.now() - started < 2000);
});
