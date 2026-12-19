import assert from "node:assert/strict";
import { test } from "node:test";
import { deleteAccount } from "./delete-account";

function deps(fail?: "data" | "files" | "clerk") {
  const calls: string[] = [];
  const step = (name: "data" | "files" | "clerk") => async (userId: string) => {
    calls.push(`${name}:${userId}`);
    if (fail === name) throw new Error(`${name} failed: secret connection string`);
  };
  return { calls, deps: { deleteData: step("data"), removeFiles: step("files"), deleteClerkUser: step("clerk") } };
}

test("deletes documents, then files, then the Clerk user last", async () => {
  const { calls, deps: d } = deps();
  await deleteAccount("user_a", d);
  assert.deepEqual(calls, ["data:user_a", "files:user_a", "clerk:user_a"]);
});

for (const failing of ["data", "files"] as const) {
  test(`a ${failing} failure stops before the Clerk user is deleted, as a retryable 502 without the cause`, async () => {
    const { calls, deps: d } = deps(failing);
    await assert.rejects(deleteAccount("user_a", d), (e: Error & { status?: number; code?: string; retryable?: boolean }) => {
      assert.equal(e.status, 502);
      assert.equal(e.code, "account_delete_incomplete");
      assert.equal(e.retryable, true);
      assert.ok(!/secret/.test(e.message));
      return true;
    });
    assert.ok(!calls.includes("clerk:user_a"));
  });
}

test("a Clerk failure is a retryable 502, and running it again finishes the job", async () => {
  const first = deps("clerk");
  await assert.rejects(deleteAccount("user_a", first.deps), { status: 502, code: "account_delete_incomplete" });
  assert.deepEqual(first.calls, ["data:user_a", "files:user_a", "clerk:user_a"]);

  const retry = deps();
  await deleteAccount("user_a", retry.deps);
  assert.deepEqual(retry.calls, ["data:user_a", "files:user_a", "clerk:user_a"]);
});
