import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { Consent, IntegrityEvent, Profile, Report, Resume, UsageLedger, InterviewSession } from "@/models";
import { grantConsent, seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { makeFakeCognito } from "@/test/fake-cognito";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
const fake = makeFakeCognito();
let uploadDir: string;
before(async () => {
  uploadDir = await mkdtemp(path.join(os.tmpdir(), "intervr-delete-"));
  process.env.LOCAL_UPLOAD_DIR = uploadDir;
  await startTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
  const { setCognitoForTests } = await import("@/lib/auth/cognito");
  fake.admin.deleted.length = 0;
  fake.failMethod("adminDeleteUser", null);
  setCognitoForTests(fake.api);
});
after(async () => {
  delete process.env.LOCAL_UPLOAD_DIR;
  await rm(uploadDir, { recursive: true, force: true });
  await stopTestDb();
});

const del = async (body: unknown = { confirm: "DELETE" }) =>
  (await import("./route")).DELETE(
    new NextRequest("http://localhost/api/v1/me", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({}) },
  );

const FILE_A = "resumes/user_a/11111111-1111-1111-1111-111111111111.pdf";
const FILE_B = "resumes/user_b/22222222-2222-2222-2222-222222222222.pdf";
const exists = (key: string) => stat(path.join(uploadDir, key)).then(() => true, () => false);

async function seedUser(userId: string, file: string) {
  await mkdir(path.dirname(path.join(uploadDir, file)), { recursive: true });
  await writeFile(path.join(uploadDir, file), "%PDF-1.4");
  await Profile.create({ userId, fullName: "Someone" });
  await Resume.create({ userId, storageKey: file });
  const session = await seedSession(userId, { status: "completed" });
  await Report.create({ sessionId: session._id, userId, overallScore: 70, recommendation: "Hire", summary: "s" });
  await IntegrityEvent.create({ sessionId: session._id, userId, type: "paste" });
  await UsageLedger.create({ userId, kind: "interview", provider: "intervr", units: 1, costUsd: 0 });
  await grantConsent([userId]);
}
const countFor = async (userId: string) =>
  (
    await Promise.all(
      [Profile, Resume, InterviewSession, Report, IntegrityEvent, UsageLedger, Consent].map((m) =>
        (m as typeof Profile).countDocuments({ userId }),
      ),
    )
  ).reduce((a, b) => a + b, 0);

test("401 signed out, and nothing is deleted", async () => {
  await seedUser("user_a", FILE_A);
  env.signInAs(null);
  assert.equal((await del()).status, 401);
  assert.ok((await countFor("user_a")) > 0);
});

test("without the exact confirmation word it is a 400 and nothing is deleted", async () => {
  await seedUser("user_a", FILE_A);
  for (const bad of [{}, { confirm: "delete" }, { confirm: true }, { confirm: "DELETE", userId: "user_b" }]) {
    assert.equal((await del(bad)).status, 400, JSON.stringify(bad));
  }
  assert.ok((await countFor("user_a")) > 0);
  assert.ok(await exists(FILE_A));
  assert.deepEqual(fake.admin.deleted, []);
});

test("deletes every document and file of the caller, then the Cognito user, clears the session cookies, and no one else's", async () => {
  await seedUser("user_a", FILE_A);
  await seedUser("user_b", FILE_B);
  const before = await countFor("user_b");

  const res = await del();
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data, { deleted: true });

  assert.equal(await countFor("user_a"), 0);
  assert.equal(await exists(FILE_A), false);
  assert.deepEqual(fake.admin.deleted, ["user_a"]);
  const cookies = res.headers.getSetCookie().join("\n");
  assert.match(cookies, /iv_access=;/);
  assert.match(cookies, /iv_refresh=;/);

  assert.equal(await countFor("user_b"), before);
  assert.ok(await exists(FILE_B));
});

test("a Cognito outage is a retryable 502 with the data already gone, and retrying succeeds", async () => {
  await seedUser("user_a", FILE_A);
  fake.failMethod("adminDeleteUser", "InternalErrorException");
  const res = await del();
  assert.equal(res.status, 502);
  const { error } = await res.json();
  assert.equal(error.code, "account_delete_incomplete");
  assert.equal(error.retryable, true);
  assert.equal(await countFor("user_a"), 0);
  assert.ok(!res.headers.getSetCookie().length, "a failed delete must not sign the person out");

  fake.failMethod("adminDeleteUser", null);
  assert.equal((await del()).status, 200);
  assert.deepEqual(fake.admin.deleted, ["user_a"]);
});
