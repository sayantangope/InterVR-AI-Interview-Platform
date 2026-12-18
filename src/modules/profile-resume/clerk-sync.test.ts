import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Profile } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { fieldsFromClerkUser, fieldsFromWebhookUser } from "./clerk-profile";
import { handleClerkWebhook } from "./clerk-webhook";
import { makeGetOrCreateProfile } from "./get-or-create";
import { getProfile, updateEditableProfile, upsertProfileFromClerk } from "./repo";

before(startTestDb);
beforeEach(clearTestDb);
after(stopTestDb);

const webhookUser = {
  id: "user_w1",
  email_addresses: [
    { id: "e1", email_address: "other@x.com" },
    { id: "e2", email_address: "main@x.com" },
  ],
  primary_email_address_id: "e2",
  first_name: "Ada",
  last_name: "Lovelace",
  username: null,
  image_url: "https://img.example/a.png",
};

function call(type: string, data: unknown) {
  return handleClerkWebhook({} as never, {
    verify: async () => ({ type, data }),
    connect: async () => {},
  });
}

test("field mappers pick the primary email and a display name", () => {
  assert.deepEqual(fieldsFromWebhookUser(webhookUser), {
    email: "main@x.com", name: "Ada Lovelace", imageUrl: "https://img.example/a.png",
  });
  assert.deepEqual(
    fieldsFromClerkUser({
      emailAddresses: [{ id: "e1", emailAddress: "a@x.com" }],
      primaryEmailAddressId: null,
      firstName: null, lastName: null, username: "ada", imageUrl: null,
    }),
    { email: "a@x.com", name: "ada" },
  );
});

test("a sparse update never wipes existing profile fields", async () => {
  await upsertProfileFromClerk("user_a", { email: "a@x.com", name: "A", imageUrl: "https://i/x" });
  await upsertProfileFromClerk("user_a", { email: "new@x.com" });
  const p = await getProfile("user_a");
  assert.equal(p!.email, "new@x.com");
  assert.equal(p!.name, "A");
  assert.equal(p!.imageUrl, "https://i/x");
});

test("webhook: bad signature is a 400 and writes nothing", async () => {
  const res = await handleClerkWebhook({} as never, {
    verify: async () => { throw new Error("bad signature"); },
    connect: async () => {},
  });
  assert.equal(res.status, 400);
  assert.equal(await Profile.countDocuments({}), 0);
});

test("webhook: user.created is idempotent and keeps onboarding state; updated syncs fields", async () => {
  assert.equal((await call("user.created", webhookUser)).status, 200);
  await updateEditableProfile("user_w1", { onboardingCompleted: true });
  assert.equal((await call("user.created", webhookUser)).status, 200); // replay
  assert.equal(await Profile.countDocuments({ userId: "user_w1" }), 1);

  await call("user.updated", { ...webhookUser, first_name: "Augusta" });
  const p = await getProfile("user_w1");
  assert.equal(p!.name, "Augusta Lovelace");
  assert.equal(p!.email, "main@x.com");
  assert.equal(p!.onboardingCompleted, true);
});

test("webhook: user.deleted removes data, replays and unknown events are acknowledged", async () => {
  await call("user.created", webhookUser);
  assert.equal((await call("user.deleted", { id: "user_w1", deleted: true })).status, 200);
  assert.equal(await Profile.countDocuments({ userId: "user_w1" }), 0);
  assert.equal((await call("user.deleted", { id: "user_w1", deleted: true })).status, 200);
  assert.equal((await call("session.created", { id: "sess_1" })).status, 200);
});

test("webhook: a processing failure returns 500 without details", async () => {
  const res = await handleClerkWebhook({} as never, {
    verify: async () => ({ type: "user.created", data: webhookUser }),
    connect: async () => { throw new Error("mongodb://secret-host failed"); },
  });
  assert.equal(res.status, 500);
  assert.ok(!JSON.stringify(await res.json()).includes("secret-host"));
});

test("getOrCreateProfile creates from Clerk once, then reuses", async () => {
  let clerkLoads = 0;
  const getOrCreate = makeGetOrCreateProfile({
    getProfile,
    loadClerkFields: async () => { clerkLoads++; return { email: "me@x.com", name: "Me" }; },
    upsert: upsertProfileFromClerk,
  });
  const first = await getOrCreate("user_f1");
  assert.equal(first.onboardingCompleted, false);
  assert.equal(first.email, "me@x.com");
  await getOrCreate("user_f1");
  assert.equal(clerkLoads, 1);
  assert.equal(await Profile.countDocuments({ userId: "user_f1" }), 1);
});

test("webhook: user.deleted also removes the user's stored files", async () => {
  const removed: string[] = [];
  const res = await handleClerkWebhook({} as never, {
    verify: async () => ({ type: "user.deleted", data: { id: "user_gone", deleted: true } }),
    connect: async () => {},
    removeFiles: async (id) => { removed.push(id); },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(removed, ["user_gone"]);
});
