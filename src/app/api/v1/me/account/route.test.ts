import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { Profile } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { noParams } from "@/test/fixtures";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
before(startTestDb);
after(stopTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
  env.clerk.passwordEnabled = false;
  env.clerk.passwordOk = true;
  env.clerk.reject = null;
  env.clerk.updates.length = 0;
  env.clerk.verifyCalls = 0;
});

const patch = async (body: unknown) => {
  const { PATCH } = await import("./route");
  return PATCH(
    new NextRequest("http://localhost/api/v1/me/account", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    noParams,
  );
};

test("401 when signed out and nothing reaches Clerk", async () => {
  env.signInAs(null);
  assert.equal((await patch({ username: "new_name" })).status, 401);
  assert.equal(env.clerk.updates.length, 0);
});

test("validates input: unknown keys, empty update, bad username, short password", async () => {
  for (const bad of [{}, { userId: "user_b", username: "valid_name" }, { username: "a b" }, { username: "abc" }, { newPassword: "short" }]) {
    assert.equal((await patch(bad)).status, 400, JSON.stringify(bad));
  }
  assert.equal(env.clerk.updates.length, 0);
});

test("updates the username for the signed-in user only", async () => {
  const res = await patch({ username: "ada_l" });
  assert.equal(res.status, 200);
  assert.deepEqual(env.clerk.updates, [{ userId: "user_a", params: { username: "ada_l" } }]);
  assert.equal((await res.json()).data.username, "ada_l");
});

test("a Google-only account can set a first password without a current one, signing out other sessions", async () => {
  const res = await patch({ newPassword: "correct horse battery" });
  assert.equal(res.status, 200);
  assert.equal(env.clerk.verifyCalls, 0);
  assert.deepEqual(env.clerk.updates[0].params, { password: "correct horse battery", signOutOfOtherSessions: true });
  assert.equal((await res.json()).data.passwordEnabled, true);
});

test("changing an existing password needs the correct current password", async () => {
  env.clerk.passwordEnabled = true;
  assert.equal((await patch({ newPassword: "correct horse battery" })).status, 400);

  env.clerk.passwordOk = false;
  assert.equal((await patch({ newPassword: "correct horse battery", currentPassword: "wrong" })).status, 403);
  assert.equal(env.clerk.updates.length, 0);

  env.clerk.passwordOk = true;
  assert.equal((await patch({ newPassword: "correct horse battery", currentPassword: "old-one" })).status, 200);
  assert.equal(env.clerk.updates.length, 1);
});

test("Clerk's own rejection (e.g. username taken) is shown as a friendly 422", async () => {
  env.clerk.reject = Object.assign(new Error("x"), {
    clerkError: true,
    errors: [{ message: "taken", longMessage: "That username is taken. Please try another." }],
  });
  const res = await patch({ username: "taken_name" });
  assert.equal(res.status, 422);
  assert.deepEqual((await res.json()).error, {
    code: "clerk_rejected", message: "That username is taken. Please try another.", retryable: false,
  });
});

test("updates the name in Clerk and in our profile", async () => {
  await Profile.create({ userId: "user_a", email: "a@example.com", fullName: "Old Name", onboardingCompleted: true });
  const res = await patch({ name: "Ada Lovelace King" });
  assert.equal(res.status, 200);
  assert.deepEqual(env.clerk.updates[0].params, { firstName: "Ada", lastName: "Lovelace King" });
  assert.equal((await Profile.findOne({ userId: "user_a" }))?.fullName, "Ada Lovelace King");
});
