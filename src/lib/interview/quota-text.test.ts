import assert from "node:assert/strict";
import { test } from "node:test";
import { isOutOfQuota, quotaText, type Quota } from "./quota-text";

// 31 Dec 18:30 UTC is 00:00 on 1 Jan in India.
const free = (used: number): Quota => ({
  limit: 3, used, remaining: Math.max(0, 3 - used), unlimited: false, resetsAt: "2026-12-31T18:30:00.000Z",
});

test("shows what is left and the reset day in Indian time", () => {
  assert.equal(quotaText(free(1)), "2 of 3 interviews left this month · resets 1 Jan");
});

test("when used up it says so and when it comes back", () => {
  assert.equal(quotaText(free(3)), "0 of 3 interviews left this month. Your quota resets on 1 Jan.");
  assert.equal(isOutOfQuota(free(3)), true);
  assert.equal(isOutOfQuota(free(2)), false);
});

test("an unlimited plan is never out of quota", () => {
  const pro: Quota = { limit: null, used: 40, remaining: null, unlimited: true, resetsAt: free(0).resetsAt };
  assert.equal(quotaText(pro), "Unlimited interviews");
  assert.equal(isOutOfQuota(pro), false);
  assert.equal(isOutOfQuota(null), false);
});
