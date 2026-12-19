import assert from "node:assert/strict";
import { test } from "node:test";
import { asPlan, istMonthStart, nextIstMonthStart, PLAN_QUOTAS, quotaView } from "./quota";

test("the IST month starts at 18:30 UTC on the last day of the previous month", () => {
  // 1 Jan 2027 00:00 IST == 31 Dec 2026 18:30 UTC
  assert.equal(istMonthStart(new Date("2026-12-31T18:29:59Z")).toISOString(), "2026-11-30T18:30:00.000Z");
  assert.equal(istMonthStart(new Date("2026-12-31T18:30:00Z")).toISOString(), "2026-12-31T18:30:00.000Z");
  assert.equal(istMonthStart(new Date("2027-01-15T05:00:00Z")).toISOString(), "2026-12-31T18:30:00.000Z");
});

test("the next reset is the following IST month start, across a year end", () => {
  assert.equal(nextIstMonthStart(new Date("2026-12-19T10:00:00Z")).toISOString(), "2026-12-31T18:30:00.000Z");
  assert.equal(nextIstMonthStart(new Date("2026-12-31T18:30:00Z")).toISOString(), "2027-01-31T18:30:00.000Z");
});

test("free = 3 a month; remaining never goes below zero", () => {
  assert.equal(PLAN_QUOTAS.free, 3);
  const now = new Date("2026-12-19T10:00:00Z");
  assert.deepEqual(quotaView("free", 1, now), {
    plan: "free", limit: 3, used: 1, remaining: 2, unlimited: false, resetsAt: "2026-12-31T18:30:00.000Z",
  });
  assert.equal(quotaView("free", 7, now).remaining, 0);
});

test("pro is unlimited", () => {
  const v = quotaView("pro", 50, new Date());
  assert.equal(v.unlimited, true);
  assert.equal(v.limit, null);
  assert.equal(v.remaining, null);
});

test("an unknown or missing plan is treated as free", () => {
  assert.equal(asPlan(undefined), "free");
  assert.equal(asPlan("enterprise"), "free");
  assert.equal(asPlan("pro"), "pro");
});
