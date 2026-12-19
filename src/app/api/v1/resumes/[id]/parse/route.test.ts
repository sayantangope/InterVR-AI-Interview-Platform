import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { Resume, UsageLedger } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { idParams } from "@/test/fixtures";
import { mockLlm, mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
const llm = mockLlm();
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

const post = async (resumeId: string) => {
  const { POST } = await import("./route");
  return POST(new NextRequest(`http://localhost/api/v1/resumes/${resumeId}/parse`, { method: "POST" }), idParams(resumeId));
};

test("401 when signed out", async () => {
  env.signInAs(null);
  assert.equal((await post("507f1f77bcf86cd799439011")).status, 401);
});

test("400 for a malformed resume id", async () => {
  assert.equal((await post("not-an-id")).status, 400);
});

test("404 for someone else's resume; it is left untouched", async () => {
  const other = await Resume.create({ userId: "user_b", storageKey: "resumes/user_b/11111111-1111-1111-1111-111111111111.pdf" });
  const res = await post(String(other._id));
  assert.equal(res.status, 404);
  assert.equal((await Resume.findById(other._id).lean())!.status, "uploaded");
});

test("404 when the stored key is not under the user's prefix (P2)", async () => {
  const bad = await Resume.create({ userId: "user_a", storageKey: "resumes/user_b/11111111-1111-1111-1111-111111111111.pdf" });
  assert.equal((await post(String(bad._id))).status, 404);
});

const KEY = "resumes/user_a/22222222-2222-2222-2222-222222222222.pdf";

test("409 when the upload never finished; the resume is not marked failed", async () => {
  const doc = await Resume.create({ userId: "user_a", storageKey: KEY });
  const res = await post(String(doc._id));
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error.code, "not_uploaded");
  assert.equal((await Resume.findById(doc._id).lean())!.status, "uploaded");
});

test("415 and 'failed' when the stored file is not a PDF (the store cannot check content)", async () => {
  const { getStorage } = await import("@/lib/storage");
  await getStorage().put(KEY, Buffer.from("<html>definitely not a pdf</html>"));
  const doc = await Resume.create({ userId: "user_a", storageKey: KEY });
  const res = await post(String(doc._id));
  assert.equal(res.status, 415);
  assert.equal((await Resume.findById(doc._id).lean())!.status, "failed");
});

const PDF = Buffer.from("%PDF-1.4 fake resume");

test("extracts the resume through the provider with the PDF as a file part and stores it", async () => {
  const { getStorage } = await import("@/lib/storage");
  await getStorage().put(KEY, PDF);
  const doc = await Resume.create({ userId: "user_a", storageKey: KEY });
  llm.respondWith({
    skills: ["TypeScript", "React"],
    experience: [{ role: "Intern", company: "Acme", duration: "2024", highlights: ["Built a UI"] }],
    projects: [{ name: "InterVR", tech_stack: ["Next.js"], description: "Mock interviews" }],
    education: { degree: "B.Tech", institution: "IIT", year: "2025", gpa: null },
    certifications: [],
    summary: "A student developer.",
  });
  const res = await post(String(doc._id));
  assert.equal(res.status, 200);
  assert.equal(llm.lastRequest()!.files, 1);
  assert.match(llm.lastRequest()!.system!, /untrusted/);

  const saved = (await Resume.findById(doc._id).lean())!;
  assert.equal(saved.status, "ready");
  assert.deepEqual(saved.parsed!.skills, ["TypeScript", "React"]);
  assert.deepEqual(saved.parsed!.projects![0].techStack, ["Next.js"]);
  const row = await UsageLedger.findOne({}).lean();
  assert.deepEqual([row!.kind, row!.operation, row!.userId, row!.sessionId], ["llm", "resume_parse", "user_a", undefined]);
});

test("an unusable model reply is a 502 and the resume is marked failed", async () => {
  const { getStorage } = await import("@/lib/storage");
  await getStorage().put(KEY, PDF);
  const doc = await Resume.create({ userId: "user_a", storageKey: KEY });
  llm.respondWith("```json\nnot an object\n```");
  const res = await post(String(doc._id));
  assert.equal(res.status, 502);
  assert.equal((await Resume.findById(doc._id).lean())!.status, "failed");
});
