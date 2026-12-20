import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { Profile } from "@/models";
import { makeFakeCognito } from "@/test/fake-cognito";
import { noParams } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
const fake = makeFakeCognito();
let sub: string;
before(startTestDb);
after(stopTestDb);
beforeEach(async () => {
  await clearTestDb();
  const { setCognitoForTests } = await import("@/lib/auth/cognito");
  fake.users.clear();
  fake.calls.length = 0;
  fake.admin.renamed.length = 0;
  fake.failMethod("changePassword", null);
  sub = fake.addConfirmedUser("a@example.com", "OldPassw0rd");
  setCognitoForTests(fake.api);
  env.signInAs(sub);
});

const patch = async (body: unknown) => {
  const { PATCH } = await import("./route");
  return PATCH(
    new NextRequest("http://localhost/api/v1/me/account", {
      method: "PATCH",
      headers: { "content-type": "application/json", origin: "http://localhost", host: "localhost" },
      body: JSON.stringify(body),
    }),
    noParams,
  );
};

test("401 when signed out and nothing reaches Cognito", async () => {
  env.signInAs(null);
  assert.equal((await patch({ name: "New Name" })).status, 401);
  assert.deepEqual(fake.calls, []);
});

test("validates input: unknown keys, empty update, username (gone), short password, password without the current one", async () => {
  for (const bad of [{}, { userId: "x", name: "Valid Name" }, { username: "valid_name" }, { newPassword: "short", currentPassword: "OldPassw0rd" }, { newPassword: "NewPassw0rd1" }]) {
    assert.equal((await patch(bad)).status, 400, JSON.stringify(bad));
  }
  assert.deepEqual(fake.calls, []);
});

test("changes the password with the correct current one", async () => {
  const res = await patch({ currentPassword: "OldPassw0rd", newPassword: "NewPassw0rd1" });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data, { name: null, passwordChanged: true });
  assert.equal(fake.users.get("a@example.com")?.password, "NewPassw0rd1");
});

test("a wrong current password is a 403 and nothing changes", async () => {
  const res = await patch({ currentPassword: "nope-nope", newPassword: "NewPassw0rd1" });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error.message, "Your current password is incorrect.");
  assert.equal(fake.users.get("a@example.com")?.password, "OldPassw0rd");
});

test("a password that breaks the pool's rule is a 422 with the rule", async () => {
  const res = await patch({ currentPassword: "OldPassw0rd", newPassword: "alllowercase" });
  assert.equal(res.status, 422);
  assert.match((await res.json()).error.message, /uppercase/);
});

test("Cognito throttling is a 429", async () => {
  fake.failMethod("changePassword", "LimitExceededException");
  assert.equal((await patch({ currentPassword: "OldPassw0rd", newPassword: "NewPassw0rd1" })).status, 429);
});

test("a rejected password leaves the name alone", async () => {
  await Profile.create({ userId: sub, email: "a@example.com", fullName: "Old Name", onboardingCompleted: true });
  const res = await patch({ name: "New Name", currentPassword: "wrong-one", newPassword: "NewPassw0rd1" });
  assert.equal(res.status, 403);
  assert.equal((await Profile.findOne({ userId: sub }))?.fullName, "Old Name");
  assert.deepEqual(fake.admin.renamed, []);
});

test("updates the name in Cognito and in our profile", async () => {
  await Profile.create({ userId: sub, email: "a@example.com", fullName: "Old Name", onboardingCompleted: true });
  const res = await patch({ name: "Ada Lovelace King" });
  assert.equal(res.status, 200);
  assert.equal(fake.users.get("a@example.com")?.name, "Ada Lovelace King");
  assert.equal((await Profile.findOne({ userId: sub }))?.fullName, "Ada Lovelace King");
});
