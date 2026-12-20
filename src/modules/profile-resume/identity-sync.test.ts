import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { makeGetOrCreateProfile } from "./get-or-create";
import { fieldsFromCognitoUser } from "./identity-fields";
import { getProfile, upsertProfileFields } from "./repo";

before(startTestDb);
beforeEach(clearTestDb);
after(stopTestDb);

test("Cognito fields keep the email and a trimmed name, and omit what is missing", () => {
  assert.deepEqual(fieldsFromCognitoUser({ email: "a@x.com", name: "  Ada Lovelace " }), { email: "a@x.com", name: "Ada Lovelace" });
  assert.deepEqual(fieldsFromCognitoUser({ email: "a@x.com", name: "   " }), { email: "a@x.com" });
  assert.deepEqual(fieldsFromCognitoUser({}), {});
});

test("a sparse update never wipes existing profile fields", async () => {
  await upsertProfileFields("user_a", { email: "a@x.com", name: "A", imageUrl: "https://i/x" });
  await upsertProfileFields("user_a", { email: "new@x.com" });
  const p = await getProfile("user_a");
  assert.equal(p!.email, "new@x.com");
  assert.equal(p!.name, "A");
  assert.equal(p!.imageUrl, "https://i/x");
});

test("getOrCreateProfile creates from the identity once, then reuses", async () => {
  let loads = 0;
  const getOrCreate = makeGetOrCreateProfile({
    getProfile,
    loadIdentityFields: async () => {
      loads++;
      return { email: "me@x.com", name: "Me" };
    },
    upsert: upsertProfileFields,
  });
  const first = await getOrCreate("sub-f1");
  assert.equal(first.onboardingCompleted, false);
  assert.equal(first.email, "me@x.com");
  await getOrCreate("sub-f1");
  assert.equal(loads, 1);
});
