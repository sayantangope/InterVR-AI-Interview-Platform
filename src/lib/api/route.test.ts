import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest, NextResponse } from "next/server";
import { stubServerOnly } from "@/test/stub-server-only";

stubServerOnly();

const REQUEST = "11111111-2222-4333-8444-555555555555";
const req = (headers: Record<string, string> = {}) => new NextRequest("http://localhost/api/v1/x", { method: "POST", headers });

test("success responses get an x-request-id (reused when valid)", async () => {
  const { withRoute } = await import("./route");
  const handler = withRoute("test.ok", async () => NextResponse.json({ data: 1 }));
  const res = await handler(req({ "x-request-id": REQUEST }), { params: Promise.resolve({}) });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("x-request-id"), REQUEST);
  assert.match((await handler(req(), { params: Promise.resolve({}) })).headers.get("x-request-id") ?? "", /^[0-9a-f-]{36}$/);
});

test("a thrown error becomes the PRD envelope and never leaks its message", async () => {
  const { withRoute } = await import("./route");
  const handler = withRoute("test.boom", async () => {
    throw new Error("E11000 duplicate key { email: a@b.c }");
  });
  const res = await handler(req(), { params: Promise.resolve({}) });
  assert.equal(res.status, 500);
  assert.ok(res.headers.get("x-request-id"));
  const body = await res.json();
  assert.equal(body.error.code, "internal");
  assert.ok(!JSON.stringify(body).includes("a@b.c"));
});

test("path params are awaited and passed to the handler", async () => {
  const { withRoute } = await import("./route");
  const handler = withRoute<{ id: string }>(
    "test.params",
    async (_req, { params }) => NextResponse.json({ data: params.id }),
    { sessionParam: "id" },
  );
  const res = await handler(req(), { params: Promise.resolve({ id: "0123456789abcdef01234567" }) });
  assert.deepEqual(await res.json(), { data: "0123456789abcdef01234567" });
});
