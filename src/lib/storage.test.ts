import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import type { S3Client } from "@aws-sdk/client-s3";
import { isResumeKeyOwnedBy, makeLocalStorage, makeS3Storage, newResumeKey, PRESIGN_EXPIRY_SECONDS } from "./storage.core";

let dir: string;
before(async () => { dir = await mkdtemp(path.join(os.tmpdir(), "intervr-storage-")); });
after(async () => { await rm(dir, { recursive: true, force: true }); });

test("a Cognito sub (UUID with hyphens) is a valid owner and cannot reach another owner's keys", () => {
  const sub = "a113fdca-c061-70cb-ae71-2aa77bd5d9b1";
  const key = newResumeKey(sub);
  assert.match(key, new RegExp(`^resumes/${sub}/[0-9a-f-]{36}\\.pdf$`));
  assert.ok(isResumeKeyOwnedBy(key, sub));
  assert.ok(!isResumeKeyOwnedBy(key, "a113fdca-c061-70cb-ae71-2aa77bd5d9b2"));
  for (const bad of ["a/b", "a.b", "..", "", "a b"]) assert.throws(() => newResumeKey(bad), bad);
});

test("keys are server-generated and tied to the owner", () => {
  const key = newResumeKey("user_abc123");
  assert.match(key, /^resumes\/user_abc123\/[0-9a-f-]{36}\.pdf$/);
  assert.ok(isResumeKeyOwnedBy(key, "user_abc123"));
  assert.ok(!isResumeKeyOwnedBy(key, "user_other"));
  assert.ok(!isResumeKeyOwnedBy("resumes/user_abc123/../x.pdf", "user_abc123"));
  assert.ok(!isResumeKeyOwnedBy(undefined, "user_abc123"));
  assert.throws(() => newResumeKey("../etc"));
});

test("local driver round-trips and removes files", async () => {
  const s = makeLocalStorage(dir);
  const key = newResumeKey("user_a");
  await s.put(key, Buffer.from("%PDF-1.4 hi"));
  assert.equal((await s.get(key)).toString(), "%PDF-1.4 hi");
  await s.remove(key);
  await assert.rejects(() => s.get(key));
  await s.remove(key); // removing twice is fine
});

test("local driver rejects path traversal and foreign key shapes", async () => {
  const s = makeLocalStorage(dir);
  for (const bad of ["../../etc/passwd", "resumes/user_a/../../x.pdf", "/abs/path.pdf", "resumes/user_a/notauuid.pdf"]) {
    await assert.rejects(() => s.get(bad), /Invalid storage key/);
    await assert.rejects(() => s.put(bad, Buffer.alloc(1)), /Invalid storage key/);
  }
});

test("removeUserFiles deletes only that user's folder", async () => {
  const s = makeLocalStorage(dir);
  await s.put(newResumeKey("user_x"), Buffer.from("a"));
  await s.put(newResumeKey("user_y"), Buffer.from("b"));
  await s.removeUserFiles("user_x");
  const users = await readdir(path.join(dir, "resumes"));
  assert.ok(!users.includes("user_x"));
  assert.ok(users.includes("user_y"));
  await s.removeUserFiles("user_x"); // idempotent
});

test("local driver has no direct upload or download URLs", async () => {
  const s = makeLocalStorage(dir);
  assert.equal(await s.presignPut(newResumeKey("user_a"), "application/pdf", 10), null);
  assert.equal(await s.presignGet(newResumeKey("user_a")), null);
});

type Sent = { name: string; input: Record<string, unknown> };

function fakeS3(responses: Record<string, unknown[]> = {}) {
  const sent: Sent[] = [];
  const client = {
    async send(cmd: { constructor: { name: string }; input: Record<string, unknown> }) {
      const name = cmd.constructor.name;
      sent.push({ name, input: cmd.input });
      return (responses[name] ?? []).shift() ?? {};
    },
  } as unknown as S3Client;
  return { client, sent };
}

test("s3 driver sends the right commands and validates keys", async () => {
  const { client, sent } = fakeS3({
    GetObjectCommand: [{ Body: { transformToByteArray: async () => new Uint8Array(Buffer.from("%PDF-x")) } }],
  });
  const s = makeS3Storage({ bucket: "b", client });
  const key = newResumeKey("user_a");
  await s.put(key, Buffer.from("%PDF-x"));
  assert.equal((await s.get(key)).toString(), "%PDF-x");
  await s.remove(key);
  assert.deepEqual(sent.map((c) => c.name), ["PutObjectCommand", "GetObjectCommand", "DeleteObjectCommand"]);
  assert.ok(sent.every((c) => c.input.Bucket === "b" && c.input.Key === key));
  for (const bad of ["../x.pdf", "resumes/user_a/notauuid.pdf", "recordings/user_a/x.webm"]) {
    await assert.rejects(() => s.get(bad), /Invalid storage key/);
    await assert.rejects(() => s.presignGet(bad), /Invalid storage key/);
  }
});

test("s3 presigned URLs expire within 5 minutes and sign type and length", async () => {
  const { client } = fakeS3();
  const calls: { name: string; input: Record<string, unknown>; opts: Record<string, unknown> }[] = [];
  const s = makeS3Storage({
    bucket: "b",
    client,
    presign: async (_c, cmd, opts) => {
      calls.push({ name: cmd.constructor.name, input: cmd.input as unknown as Record<string, unknown>, opts: opts as Record<string, unknown> });
      return "https://signed.example/url";
    },
  });
  const key = newResumeKey("user_a");
  const put = await s.presignPut(key, "application/pdf", 1234);
  assert.deepEqual(put, { url: "https://signed.example/url", headers: { "Content-Type": "application/pdf" } });
  assert.equal(await s.presignGet(key), "https://signed.example/url");
  assert.ok(PRESIGN_EXPIRY_SECONDS <= 300);
  for (const c of calls) assert.equal(c.opts.expiresIn, PRESIGN_EXPIRY_SECONDS);
  assert.equal(calls[0].input.ContentType, "application/pdf");
  assert.equal(calls[0].input.ContentLength, 1234);
  assert.ok((calls[0].opts.signableHeaders as Set<string>).has("content-length"));
});

test("s3 removeUserFiles pages through the listing and only touches that user's prefix", async () => {
  const { client, sent } = fakeS3({
    ListObjectsV2Command: [
      { Contents: [{ Key: "resumes/user_x/a.pdf" }, { Key: "resumes/user_x/b.pdf" }], IsTruncated: true, NextContinuationToken: "t1" },
      { Contents: [{ Key: "resumes/user_x/c.pdf" }], IsTruncated: false },
    ],
  });
  const s = makeS3Storage({ bucket: "b", client });
  await s.removeUserFiles("user_x");
  const lists = sent.filter((c) => c.name === "ListObjectsV2Command");
  assert.equal(lists.length, 2);
  assert.ok(lists.every((c) => c.input.Prefix === "resumes/user_x/"));
  assert.equal(lists[1].input.ContinuationToken, "t1");
  const deletes = sent.filter((c) => c.name === "DeleteObjectsCommand");
  assert.equal(deletes.length, 2);
  await assert.rejects(() => s.removeUserFiles("../x"), /Invalid user id/);
});
