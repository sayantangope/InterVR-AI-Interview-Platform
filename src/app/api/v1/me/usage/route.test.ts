import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Profile, UsageLedger } from "@/models";
import { getRequest, noParams } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
});
after(stopTestDb);

const get = async () => (await import("./route")).GET(getRequest("/api/v1/me/usage"), noParams);
const interview = (userId: string, createdAt = new Date()) =>
  UsageLedger.collection.insertOne({ userId, kind: "interview", provider: "intervr", units: 1, costUsd: 0, createdAt });

test("401 when signed out", async () => {
  env.signInAs(null);
  assert.equal((await get()).status, 401);
});

test("a new free user has all 3 interviews left, with the reset date", async () => {
  const res = await get();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  const { quota } = (await res.json()).data;
  assert.deepEqual({ ...quota, resetsAt: undefined }, {
    plan: "free", limit: 3, used: 0, remaining: 3, unlimited: false, resetsAt: undefined,
  });
  assert.ok(new Date(quota.resetsAt) > new Date());
});

test("counts only this month's interviews of the caller", async () => {
  await interview("user_a");
  await interview("user_a");
  await interview("user_a", new Date(Date.now() - 70 * 86_400_000));
  await interview("user_b");
  const { quota } = (await (await get()).json()).data;
  assert.deepEqual([quota.used, quota.remaining], [2, 1]);
});

test("pro is reported as unlimited", async () => {
  await Profile.create({ userId: "user_a", plan: "pro" });
  const { quota } = (await (await get()).json()).data;
  assert.deepEqual([quota.plan, quota.unlimited, quota.limit, quota.remaining], ["pro", true, null, null]);
});
