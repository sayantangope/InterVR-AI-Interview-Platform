import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Profile } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { fieldsFromClerkUser, fieldsFromWebhookUser } from "./clerk-profile";
import { makeGetOrCreateProfile } from "./get-or-create";
import { getProfile, upsertProfileFromClerk } from "./repo";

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
