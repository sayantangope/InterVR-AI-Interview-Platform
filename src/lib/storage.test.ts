import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { isResumeKeyOwnedBy, makeLocalStorage, newResumeKey } from "./storage.core";

let dir: string;
before(async () => { dir = await mkdtemp(path.join(os.tmpdir(), "intervr-storage-")); });
after(async () => { await rm(dir, { recursive: true, force: true }); });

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
