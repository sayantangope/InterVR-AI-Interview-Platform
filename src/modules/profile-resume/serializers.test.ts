import assert from "node:assert/strict";
import { test } from "node:test";
import { toClientProfile } from "./serializers";

const profile = {
  fullName: "Ada L", institutionName: "IIT", yearOfStudy: "3rd Year", cgpa: 8.5,
  country: "India", state: "WB", techStack: "Full Stack Developer",
  onboardingCompleted: true, imageUrl: "https://i/x", email: "a@x.com",
};

test("maps to the legacy snake_case shape and hides server-only fields", () => {
  const out = toClientProfile({ ...profile, plan: "pro", credits: 99 } as never, { status: "ready", parsed: { skills: ["js"] } });
  assert.equal(out.full_name, "Ada L");
  assert.equal(out.onboarding_completed, true);
  assert.equal(out.has_resume, true);
  assert.deepEqual(out.processed_resume, { skills: ["js"] });
  assert.ok(!("plan" in out) && !("credits" in out) && !("storageKey" in out));
});

test("processed_resume stays null until parsing finishes", () => {
  assert.equal(toClientProfile(profile, { status: "processing" }).processed_resume, null);
  const none = toClientProfile(profile, null);
  assert.equal(none.has_resume, false);
  assert.equal(none.resume_status, null);
});
