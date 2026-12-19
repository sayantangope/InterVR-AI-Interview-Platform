import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { Resume } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
let uploadDir: string;
before(async () => {
  uploadDir = await mkdtemp(path.join(os.tmpdir(), "intervr-parse-"));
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

const post = (body: unknown) =>
  new NextRequest("http://localhost/api/process-resume", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

test("401 when signed out", async () => {
  env.signInAs(null);
  const { POST } = await import("./route");
  assert.equal((await POST(post({ resumeId: "x" }))).status, 401);
});

test("400 for a malformed body or id, and the old client-supplied fields are rejected", async () => {
  const { POST } = await import("./route");
  assert.equal((await POST(post({}))).status, 400);
  assert.equal((await POST(post({ resumeId: "not-an-id" }))).status, 400);
  assert.equal((await POST(post({ resumeId: "x", resumeUrl: "http://evil", userId: "user_b" }))).status, 400);
});

test("404 for someone else's resume; it is left untouched", async () => {
  const other = await Resume.create({ userId: "user_b", storageKey: "resumes/user_b/11111111-1111-1111-1111-111111111111.pdf" });
  const { POST } = await import("./route");
  const res = await POST(post({ resumeId: String(other._id) }));
  assert.equal(res.status, 404);
  assert.equal((await Resume.findById(other._id).lean())!.status, "uploaded");
});

test("404 when the stored key is not under the user's prefix (P2)", async () => {
  const bad = await Resume.create({ userId: "user_a", storageKey: "resumes/user_b/11111111-1111-1111-1111-111111111111.pdf" });
  const { POST } = await import("./route");
  assert.equal((await POST(post({ resumeId: String(bad._id) }))).status, 404);
});

const KEY = "resumes/user_a/22222222-2222-2222-2222-222222222222.pdf";

test("409 when the upload never finished; the resume is not marked failed", async () => {
  const doc = await Resume.create({ userId: "user_a", storageKey: KEY });
  const { POST } = await import("./route");
  const res = await POST(post({ resumeId: String(doc._id) }));
  assert.equal(res.status, 409);
  assert.equal((await res.json()).code, "not_uploaded");
  assert.equal((await Resume.findById(doc._id).lean())!.status, "uploaded");
});

test("415 and 'failed' when the stored file is not a PDF (the store cannot check content)", async () => {
  const { getStorage } = await import("@/lib/storage");
  await getStorage().put(KEY, Buffer.from("<html>definitely not a pdf</html>"));
  const doc = await Resume.create({ userId: "user_a", storageKey: KEY });
  const { POST } = await import("./route");
  const res = await POST(post({ resumeId: String(doc._id) }));
  assert.equal(res.status, 415);
  assert.equal((await Resume.findById(doc._id).lean())!.status, "failed");
});
