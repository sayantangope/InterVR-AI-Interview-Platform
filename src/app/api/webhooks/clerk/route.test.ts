import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { Profile } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

// Real Svix signature verification (verifyWebhook) with a throwaway secret.
const SECRET = "whsec_" + randomBytes(24).toString("base64");
process.env.CLERK_WEBHOOK_SIGNING_SECRET = SECRET;
process.env.STORAGE_DRIVER = "local";
mockRouteEnv();

before(startTestDb);
after(stopTestDb);
beforeEach(clearTestDb);

function signed(event: object, opts: { badSignature?: boolean } = {}) {
  const body = JSON.stringify(event);
  const id = "msg_" + randomBytes(6).toString("hex");
  const ts = String(Math.floor(Date.now() / 1000));
  const key = Buffer.from(SECRET.slice("whsec_".length), "base64");
  const sig = createHmac("sha256", key).update(`${id}.${ts}.${body}`).digest("base64");
  return new NextRequest("http://localhost/api/webhooks/clerk", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "svix-id": id,
      "svix-timestamp": ts,
      "svix-signature": opts.badSignature ? "v1,AAAA" : `v1,${sig}`,
    },
    body,
  });
}

const userEvent = (type: string, first = "Ada") => ({
  type,
  object: "event",
  data: {
    id: "user_webhookTest1",
    first_name: first,
    last_name: "Lovelace",
    image_url: "https://img.example.com/a.png",
    primary_email_address_id: "e1",
    email_addresses: [{ id: "e1", email_address: "ada@example.com" }],
  },
});

const post = async (req: NextRequest) => (await import("./route")).POST(req);

test("rejects a bad signature and writes nothing", async () => {
  assert.equal((await post(signed(userEvent("user.created"), { badSignature: true }))).status, 400);
  assert.equal(await Profile.countDocuments(), 0);
});

test("user.created makes one profile, and a replay changes nothing", async () => {
  assert.equal((await post(signed(userEvent("user.created")))).status, 200);
  assert.equal((await post(signed(userEvent("user.created")))).status, 200);
  const profiles = await Profile.find({ userId: "user_webhookTest1" });
  assert.equal(profiles.length, 1);
  assert.equal(profiles[0].email, "ada@example.com");
  assert.equal(profiles[0].onboardingCompleted, false);
});

test("user.updated syncs the name without resetting onboarding", async () => {
  await post(signed(userEvent("user.created")));
  await Profile.updateOne({ userId: "user_webhookTest1" }, { onboardingCompleted: true });
  assert.equal((await post(signed(userEvent("user.updated", "Augusta")))).status, 200);
  const p = await Profile.findOne({ userId: "user_webhookTest1" });
  assert.equal(p?.name, "Augusta Lovelace");
  assert.equal(p?.onboardingCompleted, true);
});

test("user.deleted removes the profile and is safe to repeat", async () => {
  await post(signed(userEvent("user.created")));
  assert.equal((await post(signed(userEvent("user.deleted")))).status, 200);
  assert.equal(await Profile.countDocuments({ userId: "user_webhookTest1" }), 0);
  assert.equal((await post(signed(userEvent("user.deleted")))).status, 200);
});
