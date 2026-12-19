import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Consent } from "@/models";
import { getRequest, jsonRequest, noParams } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
});
after(stopTestDb);

const route = () => import("./route");

test("401 signed out, on both methods", async () => {
  env.signInAs(null);
  const { GET, POST } = await route();
  assert.equal((await GET(getRequest("/api/v1/me/consents"), noParams)).status, 401);
  assert.equal((await POST(jsonRequest("/api/v1/me/consents", { kind: "terms" }), noParams)).status, 401);
});

test("POST records the current version for the caller, GET reports it", async () => {
  const { GET, POST } = await route();
  const res = await POST(jsonRequest("/api/v1/me/consents", { kind: "camera_mic" }), noParams);
  assert.equal(res.status, 201);
  const { consent } = (await res.json()).data;
  assert.equal(consent.current, true);

  const got = await GET(getRequest("/api/v1/me/consents"), noParams);
  assert.equal(got.headers.get("cache-control"), "no-store");
  const { consents } = (await got.json()).data;
  assert.equal(consents.camera_mic.current, true);
  assert.equal(consents.terms.current, false);

  const stored = await Consent.findOne({ userId: "user_a" }).lean();
  assert.equal(stored!.kind, "camera_mic");
});

test("the client cannot choose the version, the user or an unknown kind", async () => {
  const { POST } = await route();
  for (const bad of [
    { kind: "camera_mic", version: "1999" },
    { kind: "camera_mic", userId: "user_b" },
    { kind: "marketing" },
    {},
  ]) {
    assert.equal((await POST(jsonRequest("/x", bad), noParams)).status, 400, JSON.stringify(bad));
  }
  assert.equal(await Consent.countDocuments({}), 0);
});

test("one user's consent does not count for another", async () => {
  const { GET, POST } = await route();
  await POST(jsonRequest("/x", { kind: "terms" }), noParams);
  env.signInAs("user_b");
  const { consents } = (await (await GET(getRequest("/x"), noParams)).json()).data;
  assert.equal(consents.terms.current, false);
});
