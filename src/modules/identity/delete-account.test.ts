import assert from "node:assert/strict";
import { test } from "node:test";
import { deleteAccount } from "./delete-account";

function deps(fail?: "data" | "files" | "signin") {
  const calls: string[] = [];
  const step = (name: "data" | "files" | "signin") => async (userId: string) => {
    calls.push(`${name}:${userId}`);
    if (fail === name) throw new Error(`${name} failed: secret connection string`);
  };
  return { calls, deps: { deleteData: step("data"), removeFiles: step("files"), deleteSignIn: step("signin") } };
}

test("deletes documents, then files, then the sign-in account last", async () => {
  const { calls, deps: d } = deps();
  await deleteAccount("user_a", d);
  assert.deepEqual(calls, ["data:user_a", "files:user_a", "signin:user_a"]);
});

for (const failing of ["data", "files"] as const) {
  test(`a ${failing} failure stops before the account is deleted, as a retryable 502 without the cause`, async () => {
    const { calls, deps: d } = deps(failing);
    await assert.rejects(deleteAccount("user_a", d), (e: Error & { status?: number; code?: string; retryable?: boolean }) => {
      assert.equal(e.status, 502);
      assert.equal(e.code, "account_delete_incomplete");
      assert.equal(e.retryable, true);
      assert.ok(!/secret/.test(e.message));
      return true;
    });
    assert.ok(!calls.includes("signin:user_a"));
  });
}

test("a sign-in account failure is a retryable 502, and running it again finishes the job", async () => {
  const first = deps("signin");
  await assert.rejects(deleteAccount("user_a", first.deps), { status: 502, code: "account_delete_incomplete" });
  assert.deepEqual(first.calls, ["data:user_a", "files:user_a", "signin:user_a"]);

  const retry = deps();
  await deleteAccount("user_a", retry.deps);
  assert.deepEqual(retry.calls, ["data:user_a", "files:user_a", "signin:user_a"]);
});
