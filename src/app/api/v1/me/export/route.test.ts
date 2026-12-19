import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Profile } from "@/models";
import { getRequest, noParams, seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
});
after(stopTestDb);

const get = async () => (await import("./route")).GET(getRequest("/api/v1/me/export"), noParams);

test("401 signed out", async () => {
  env.signInAs(null);
  assert.equal((await get()).status, 401);
});

test("downloads one JSON file of the caller's data", async () => {
  await Profile.create({ userId: "user_a", fullName: "Ada Lovelace" });
  await Profile.create({ userId: "user_b", fullName: "Someone Else" });
  await seedSession("user_a", { status: "completed" });
  await seedSession("user_b", { status: "completed" });

  const res = await get();
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type")!, /^application\/json/);
  assert.match(res.headers.get("content-disposition")!, /^attachment; filename="intervr-export-\d{4}-\d{2}-\d{2}\.json"$/);
  assert.equal(res.headers.get("cache-control"), "no-store");

  const body = await res.json();
  assert.equal(body.format, "intervr-export-v1");
  assert.equal(body.profile.fullName, "Ada Lovelace");
  assert.equal(body.interviews.length, 1);
  assert.ok(!JSON.stringify(body).includes("Someone Else"));
});
