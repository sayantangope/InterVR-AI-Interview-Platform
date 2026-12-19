import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

mockRouteEnv();
before(startTestDb);
after(stopTestDb);

test("GET answers 200 with mongodb up, uncached and without auth", async () => {
  const { GET } = await import("./route");
  const res = await GET();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.deepEqual(await res.json(), { status: "ok", checks: { mongodb: "up" } });
});

test("HEAD stays a cheap 200", async () => {
  const { HEAD } = await import("./route");
  assert.equal((await HEAD()).status, 200);
});
