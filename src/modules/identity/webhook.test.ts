import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Profile } from "@/models";
import { getProfile, updateEditableProfile } from "@/modules/profile-resume/repo";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

// The webhook handler goes through the profile-resume and other modules' services,
// which need Clerk and `server-only` stubbed.
mockRouteEnv();
before(startTestDb);
beforeEach(clearTestDb);
after(stopTestDb);

const handler = async () => (await import("./service")).handleClerkWebhook;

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

async function call(type: string, data: unknown) {
  return (await handler())({} as never, {
    verify: async () => ({ type, data }),
    connect: async () => {},
  });
}

test("webhook: bad signature is a 400 and writes nothing", async () => {
  const res = await (await handler())({} as never, {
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
  const res = await (await handler())({} as never, {
    verify: async () => ({ type: "user.created", data: webhookUser }),
    connect: async () => { throw new Error("mongodb://secret-host failed"); },
  });
  assert.equal(res.status, 500);
  assert.ok(!JSON.stringify(await res.json()).includes("secret-host"));
});

test("webhook: user.deleted also removes the user's stored files", async () => {
  const removed: string[] = [];
  const res = await (await handler())({} as never, {
    verify: async () => ({ type: "user.deleted", data: { id: "user_gone", deleted: true } }),
    connect: async () => {},
    removeFiles: async (id) => { removed.push(id); },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(removed, ["user_gone"]);
});
