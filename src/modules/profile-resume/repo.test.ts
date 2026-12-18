import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { createResume, getLatestResume, getProfile, getResume, updateEditableProfile, upsertProfileFromClerk } from "./repo";

before(startTestDb);
beforeEach(clearTestDb);
after(stopTestDb);

test("clerk sync is idempotent and keeps onboarding state", async () => {
  await upsertProfileFromClerk("user_a", { email: "a@x.com", name: "A" });
  await updateEditableProfile("user_a", { onboardingCompleted: true });
  await upsertProfileFromClerk("user_a", { email: "new@x.com", name: "A2" });
  const p = await getProfile("user_a");
  assert.equal(p!.email, "new@x.com");
  assert.equal(p!.onboardingCompleted, true);
});

test("clients cannot write server-only fields", async () => {
  await upsertProfileFromClerk("user_a", { email: "a@x.com" });
  await updateEditableProfile("user_a", { plan: "pro", credits: 999, fullName: "Ann" } as never);
  const p = await getProfile("user_a");
  assert.equal(p!.plan, "free");
  assert.equal(p!.credits, 0);
  assert.equal(p!.fullName, "Ann");
});

test("cgpa is validated", async () => {
  await upsertProfileFromClerk("user_a", {});
  await assert.rejects(() => updateEditableProfile("user_a", { cgpa: 12 }));
});

test("resumes are scoped to their owner", async () => {
  const r = await createResume("user_a", "resumes/user_a/x.pdf");
  assert.equal(r.status, "uploaded");
  assert.equal(await getResume("user_b", String(r._id)), null);
  assert.ok(await getResume("user_a", String(r._id)));
});

test("a new resume becomes the only active one and bumps the version", async () => {
  const first = await createResume("user_a", "resumes/user_a/1.pdf");
  const second = await createResume("user_a", "resumes/user_a/2.pdf");
  await createResume("user_b", "resumes/user_b/1.pdf");
  assert.equal(second.version, 2);
  const latest = await getLatestResume("user_a");
  assert.equal(String(latest!._id), String(second._id));
  assert.equal((await getResume("user_a", String(first._id)))!.isActive, false);
  assert.equal((await getLatestResume("user_b"))!.isActive, true);
});
