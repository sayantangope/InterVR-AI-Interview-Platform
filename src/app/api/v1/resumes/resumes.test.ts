import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { Resume } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { noParams, idParams } from "@/test/fixtures";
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
  await rm(path.join(uploadDir, "resumes"), { recursive: true, force: true });
  await clearTestDb();
  env.signInAs("user_a");
});
after(async () => {
  await stopTestDb();
  await rm(uploadDir, { recursive: true, force: true });
});

const urlRoute = () => import("./upload-url/route");
const fileRoute = () => import("./[id]/file/route");
const MB = 1024 * 1024;

const start = (body: unknown) =>
  new NextRequest("http://localhost/api/v1/resumes/upload-url", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

const put = (id: string, bytes: Buffer | string, type = "application/pdf") =>
  new NextRequest(`http://localhost/api/v1/resumes/${id}/file`, {
    method: "PUT",
    headers: { "content-type": type },
    body: new Uint8Array(Buffer.from(bytes)),
  });
const ctx = idParams;

test("upload-url: 401 signed out; rejects wrong type, bad size and extra fields", async () => {
  const { POST } = await urlRoute();
  env.signInAs(null);
  assert.equal((await POST(start({ contentType: "application/pdf", size: 10 }), noParams)).status, 401);

  env.signInAs("user_a");
  for (const bad of [
    { contentType: "text/plain", size: 10 },
    { contentType: "application/pdf", size: 0 },
    { contentType: "application/pdf", size: 5 * MB + 1 },
    { contentType: "application/pdf", size: 10, userId: "user_b", key: "resumes/user_b/x.pdf" },
    {},
  ]) {
    assert.equal((await POST(start(bad), noParams)).status, 400, JSON.stringify(bad));
  }
  assert.equal(await Resume.countDocuments({}), 0);
});

test("upload-url: the server picks a key under the caller's prefix and creates an 'uploaded' resume", async () => {
  const { POST } = await urlRoute();
  const res = await POST(start({ contentType: "application/pdf", size: 1000 }), noParams);
  assert.equal(res.status, 201);
  const body = (await res.json()).data;
  const doc = await Resume.findById(body.resumeId).lean();
  assert.equal(doc!.userId, "user_a");
  assert.equal(doc!.status, "uploaded");
  assert.match(doc!.storageKey, /^resumes\/user_a\/[0-9a-f-]{36}\.pdf$/);
  assert.equal(body.url, `/api/v1/resumes/${body.resumeId}/file`); // local driver
  assert.equal(body.headers["Content-Type"], "application/pdf");
});

test("file PUT (local): stores a valid PDF once, under the user's prefix", async () => {
  const { POST } = await urlRoute();
  const { PUT } = await fileRoute();
  const { resumeId } = (await (await POST(start({ contentType: "application/pdf", size: 14 }), noParams)).json()).data;

  assert.equal((await PUT(put(resumeId, "%PDF-1.4 hello"), ctx(resumeId))).status, 204);
  assert.equal((await readdir(path.join(uploadDir, "resumes", "user_a"))).length, 1);
  // Once the resume moves past 'uploaded' (e.g. parsing finished), the file can't be replaced.
  await Resume.updateOne({ _id: resumeId }, { $set: { status: "ready" } });
  assert.equal((await PUT(put(resumeId, "%PDF-1.4 evil"), ctx(resumeId))).status, 404);
});

test("file PUT (local): rejects non-PDF bytes, wrong type, oversize, empty, signed out", async () => {
  const { POST } = await urlRoute();
  const { PUT } = await fileRoute();
  const { resumeId } = (await (await POST(start({ contentType: "application/pdf", size: 14 }), noParams)).json()).data;

  assert.equal((await PUT(put(resumeId, "not a pdf at all"), ctx(resumeId))).status, 415);
  assert.equal((await PUT(put(resumeId, "%PDF-1.4 x", "text/plain"), ctx(resumeId))).status, 415);
  assert.equal((await PUT(put(resumeId, Buffer.alloc(5 * MB + 1, 1)), ctx(resumeId))).status, 413);
  assert.equal((await PUT(put(resumeId, ""), ctx(resumeId))).status, 400);
  env.signInAs(null);
  assert.equal((await PUT(put(resumeId, "%PDF-1.4 x"), ctx(resumeId))).status, 401);
  await assert.rejects(() => readdir(path.join(uploadDir, "resumes", "user_a")));
});

test("file PUT (local): someone else's resume and a malformed id are 404/400", async () => {
  const { POST } = await urlRoute();
  const { PUT } = await fileRoute();
  const { resumeId } = (await (await POST(start({ contentType: "application/pdf", size: 14 }), noParams)).json()).data;
  env.signInAs("user_b");
  assert.equal((await PUT(put(resumeId, "%PDF-1.4 x"), ctx(resumeId))).status, 404);
  env.signInAs("user_a");
  assert.equal((await PUT(put("nope", "%PDF-1.4 x"), ctx("nope"))).status, 400);
});
