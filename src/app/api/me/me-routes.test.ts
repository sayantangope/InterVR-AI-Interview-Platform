import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { Profile, Resume } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
let uploadDir: string;

before(async () => {
  uploadDir = await mkdtemp(path.join(os.tmpdir(), "intervr-uploads-"));
  process.env.STORAGE_DRIVER = "local";
  process.env.LOCAL_UPLOAD_DIR = uploadDir;
  await startTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
});
after(async () => {
  await stopTestDb();
  await rm(uploadDir, { recursive: true, force: true });
});

const profileRoute = () => import("./profile/route");
const resumeRoute = () => import("./resume/route");

function json(body: unknown, method = "PATCH") {
  return new NextRequest("http://localhost/api/me/profile", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function upload(bytes: Buffer | string, type = "application/pdf") {
  const form = new FormData();
  form.set("file", new File([new Uint8Array(Buffer.from(bytes))], "cv.pdf", { type }));
  return new NextRequest("http://localhost/api/me/resume", { method: "POST", body: form });
}

test("profile routes return 401 when signed out", async () => {
  env.signInAs(null);
  const { GET, PATCH } = await profileRoute();
  assert.equal((await GET()).status, 401);
  assert.equal((await PATCH(json({ fullName: "Ada Lovelace" }))).status, 401);
});

test("GET creates the profile from Clerk when the webhook has not arrived", async () => {
  const { GET } = await profileRoute();
  const res = await GET();
  assert.equal(res.status, 200);
  const { profile } = await res.json();
  assert.equal(profile.onboarding_completed, false);
  assert.equal(profile.email, "test@example.com");
  assert.equal(await Profile.countDocuments({ userId: "user_a" }), 1);
});

test("PATCH updates editable fields only", async () => {
  const { PATCH } = await profileRoute();
  const ok = await PATCH(json({ fullName: "Ada Lovelace", cgpa: 9.1, onboardingCompleted: true }));
  assert.equal(ok.status, 200);
  const { profile } = await ok.json();
  assert.equal(profile.full_name, "Ada Lovelace");
  assert.equal(profile.cgpa, 9.1);
  assert.equal(profile.onboarding_completed, true);

  for (const bad of [{ plan: "pro" }, { credits: 100 }, { userId: "user_b" }, { cgpa: 11 }]) {
    assert.equal((await PATCH(json(bad))).status, 400, JSON.stringify(bad));
  }
  const stored = await Profile.findOne({ userId: "user_a" }).lean();
  assert.equal(stored!.plan, "free");
  assert.equal(stored!.credits, 0);
});

test("resume upload: 401 signed out, rejects non-PDF, accepts a PDF and stores it under the user's prefix", async () => {
  const { POST } = await resumeRoute();
  env.signInAs(null);
  assert.equal((await POST(upload("%PDF-1.4 x"))).status, 401);

  env.signInAs("user_a");
  assert.equal((await POST(upload("not a pdf at all"))).status, 415);
  assert.equal((await POST(upload("%PDF-1.4 x", "text/plain"))).status, 415);
  assert.equal((await POST(upload(Buffer.alloc(5 * 1024 * 1024 + 1, 1)))).status, 413);
  assert.equal(await Resume.countDocuments({}), 0);

  const res = await POST(upload("%PDF-1.4 hello"));
  assert.equal(res.status, 201);
  const { resumeId } = await res.json();
  const doc = await Resume.findById(resumeId).lean();
  assert.equal(doc!.userId, "user_a");
  assert.match(doc!.storageKey, /^resumes\/user_a\/[0-9a-f-]{36}\.pdf$/);
  assert.equal((await readdir(path.join(uploadDir, "resumes", "user_a"))).length, 1);
});
