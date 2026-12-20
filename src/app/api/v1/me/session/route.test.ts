import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { getRequest, noParams } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
before(startTestDb);
beforeEach(clearTestDb);
after(stopTestDb);

const get = async () => (await import("./route")).GET(getRequest("/api/v1/me/session"), noParams);

test("401 when signed out", async () => {
  env.signInAs(null);
  assert.equal((await get()).status, 401);
});

test("signed in: the id comes from the session, the name and email from the profile created on first sight", async () => {
  env.signInAs("sub-1");
  const res = await get();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual((await res.json()).data, { userId: "sub-1", email: "test@example.com", name: "Test User" });
});
