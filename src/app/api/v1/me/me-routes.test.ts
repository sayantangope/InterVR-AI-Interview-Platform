import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { Profile } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { getRequest, grantConsent, noParams } from "@/test/fixtures";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
before(async () => {
  await startTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
});
after(stopTestDb);

const profileRoute = () => import("./profile/route");

function json(body: unknown, method = "PATCH") {
  return new NextRequest("http://localhost/api/v1/me/profile", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("profile routes return 401 when signed out", async () => {
  env.signInAs(null);
  const { GET, PATCH } = await profileRoute();
  assert.equal((await GET(getRequest("/api/v1/me/profile"), noParams)).status, 401);
  assert.equal((await PATCH(json({ fullName: "Ada Lovelace" }), noParams)).status, 401);
});

test("GET creates the profile from Clerk when the webhook has not arrived", async () => {
  const { GET } = await profileRoute();
  const res = await GET(getRequest("/api/v1/me/profile"), noParams);
  assert.equal(res.status, 200);
  const { profile } = (await res.json()).data;
  assert.equal(profile.onboarding_completed, false);
  assert.equal(profile.email, "test@example.com");
  assert.equal(await Profile.countDocuments({ userId: "user_a" }), 1);
});

test("PATCH onboardingCompleted needs the current terms consent (409 terms_required)", async () => {
  const { PATCH } = await profileRoute();
  const res = await PATCH(json({ fullName: "Ada Lovelace", onboardingCompleted: true }), noParams);
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error.code, "terms_required");
  const stored = await Profile.findOne({ userId: "user_a" }).lean();
  assert.ok(!stored?.onboardingCompleted);
  // Saving other profile fields never needs the consent.
  assert.equal((await PATCH(json({ fullName: "Ada Lovelace" }), noParams)).status, 200);
});

test("PATCH updates editable fields only", async () => {
  const { PATCH } = await profileRoute();
  await grantConsent(["user_a"], ["terms"]);
  const ok = await PATCH(json({ fullName: "Ada Lovelace", cgpa: 9.1, onboardingCompleted: true }), noParams);
  assert.equal(ok.status, 200);
  const { profile } = (await ok.json()).data;
  assert.equal(profile.full_name, "Ada Lovelace");
  assert.equal(profile.cgpa, 9.1);
  assert.equal(profile.onboarding_completed, true);

  for (const bad of [{ plan: "pro" }, { credits: 100 }, { userId: "user_b" }, { cgpa: 11 }]) {
    assert.equal((await PATCH(json(bad), noParams)).status, 400, JSON.stringify(bad));
  }
  const stored = await Profile.findOne({ userId: "user_a" }).lean();
  assert.equal(stored!.plan, "free");
  assert.equal(stored!.credits, 0);
});
