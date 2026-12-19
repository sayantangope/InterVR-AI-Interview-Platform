import assert from "node:assert/strict";
import { test } from "node:test";
import { stubServerOnly } from "@/test/stub-server-only";

stubServerOnly();
const load = () => import("./breaker");

function make(opts: { threshold?: number; windowMs?: number; cooldownMs?: number } = {}) {
  const clock = { t: 1_000_000 };
  return { clock, now: () => clock.t, opts };
}
async function breaker(opts: { threshold?: number; windowMs?: number; cooldownMs?: number } = {}) {
  const { CircuitBreaker } = await load();
  const c = make(opts);
  return { b: new CircuitBreaker({ ...opts, now: c.now }), clock: c.clock };
}

test("stays closed below the threshold", async () => {
  const { b } = await breaker();
  for (let i = 0; i < 4; i++) b.onFailure();
  assert.equal(b.state, "closed");
  assert.equal(b.canRequest(), true);
});

test("opens after 5 failures within 30 s and refuses calls", async () => {
  const { b, clock } = await breaker();
  for (let i = 0; i < 5; i++) {
    b.onFailure();
    clock.t += 1_000;
  }
  assert.equal(b.state, "open");
  assert.equal(b.canRequest(), false);
});

test("failures older than the window do not count", async () => {
  const { b, clock } = await breaker();
  for (let i = 0; i < 4; i++) b.onFailure();
  clock.t += 31_000;
  b.onFailure();
  assert.equal(b.state, "closed");
});

test("a success clears the failure count", async () => {
  const { b } = await breaker();
  for (let i = 0; i < 4; i++) b.onFailure();
  b.onSuccess();
  b.onFailure();
  assert.equal(b.state, "closed");
});

test("after the cooldown exactly one probe is allowed; success closes it", async () => {
  const { b, clock } = await breaker();
  for (let i = 0; i < 5; i++) b.onFailure();
  clock.t += 30_000;
  assert.equal(b.state, "half-open");
  assert.equal(b.canRequest(), true);
  assert.equal(b.canRequest(), false, "only one probe at a time");
  b.onSuccess();
  assert.equal(b.state, "closed");
  assert.equal(b.canRequest(), true);
});

test("a failed probe re-opens it for another full cooldown", async () => {
  const { b, clock } = await breaker();
  for (let i = 0; i < 5; i++) b.onFailure();
  clock.t += 30_000;
  assert.equal(b.canRequest(), true);
  b.onFailure();
  assert.equal(b.state, "open");
  clock.t += 29_000;
  assert.equal(b.canRequest(), false);
  clock.t += 1_000;
  assert.equal(b.canRequest(), true);
});

test("a neutral outcome (caller cancelled) frees the probe slot without counting", async () => {
  const { b, clock } = await breaker();
  for (let i = 0; i < 5; i++) b.onFailure();
  clock.t += 30_000;
  assert.equal(b.canRequest(), true);
  b.onNeutral();
  assert.equal(b.canRequest(), true);
});
