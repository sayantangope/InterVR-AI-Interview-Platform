import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { NextRequest } from "next/server";
import { stubServerOnly } from "@/test/stub-server-only";

stubServerOnly();
const reported: unknown[] = [];
const users: unknown[] = [];
mock.module("@sentry/nextjs", {
  exports: {
    captureException: (e: unknown) => void reported.push(e),
    setUser: (u: unknown) => void users.push(u),
  },
} as unknown as Parameters<typeof mock.module>[1]);

const call = async (handler: (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>) =>
  handler(new NextRequest("http://localhost/api/v1/x"), { params: Promise.resolve({}) });

test("an unexpected error is reported to Sentry, an expected AppError is not", async () => {
  const { withRoute } = await import("./route");
  const { notFound } = await import("@/lib/errors");

  const bug = new Error("unexpected");
  assert.equal((await call(withRoute("t.bug", async () => { throw bug; }))).status, 500);
  assert.deepEqual(reported, [bug]);

  assert.equal((await call(withRoute("t.404", async () => { throw notFound(); }))).status, 404);
  assert.equal(reported.length, 1, "an expected error must not be reported");
});

test("identifyUser tags errors with the Clerk id and nothing else", async () => {
  const { identifyUser } = await import("@/lib/monitoring");
  identifyUser("user_abc");
  assert.deepEqual(users, [{ id: "user_abc" }]);
});
