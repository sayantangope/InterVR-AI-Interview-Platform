import assert from "node:assert/strict";
import { test } from "node:test";
import { Writable } from "node:stream";
import { stubServerOnly } from "@/test/stub-server-only";

stubServerOnly();

function sink() {
  const lines: Record<string, unknown>[] = [];
  const destination = new Writable({
    write(chunk, _enc, done) {
      for (const line of String(chunk).split("\n").filter(Boolean)) lines.push(JSON.parse(line));
      done();
    },
  });
  return { lines, destination };
}

const SESSION = "0123456789abcdef01234567";
const REQUEST = "11111111-2222-4333-8444-555555555555";

test("lines carry service, level name, requestId and sessionId", async () => {
  const { createLogger, runWithRequestContext, bindSession, log } = await import("./logger");
  const { lines, destination } = sink();
  runWithRequestContext(
    REQUEST,
    () => {
      log().info("before");
      bindSession(SESSION);
      log().info({ status: 200 }, "after");
    },
    createLogger({ level: "info", destination }),
  );
  assert.equal(lines[0].requestId, REQUEST);
  assert.equal(lines[0].sessionId, undefined);
  assert.equal(lines[0].level, "info");
  assert.equal(lines[0].service, "intervr");
  assert.equal(lines[1].sessionId, SESSION);
  assert.equal(lines[1].requestId, REQUEST);
});

test("a session id that is not an id is ignored (no log injection)", async () => {
  const { createLogger, runWithRequestContext, bindSession, log } = await import("./logger");
  const { lines, destination } = sink();
  runWithRequestContext(
    REQUEST,
    () => {
      bindSession('x"}\n{"admin":true');
      log().info("x");
    },
    createLogger({ destination }),
  );
  assert.equal(lines.length, 1);
  assert.equal(lines[0].sessionId, undefined);
});

test("personal-data fields are redacted even if logged by mistake", async () => {
  const { createLogger } = await import("./logger");
  const { lines, destination } = sink();
  createLogger({ destination }).info(
    { transcript: "my answer", email: "a@b.c", nested: { answer: "x", code: "print(1)" }, ok: 1 },
    "oops",
  );
  const line = JSON.stringify(lines[0]);
  for (const secret of ["my answer", "a@b.c", "print(1)"]) assert.ok(!line.includes(secret), secret);
  assert.equal(lines[0].ok, 1);
});

test("requestIdFrom reuses a valid UUID and replaces anything else", async () => {
  const { requestIdFrom } = await import("./logger");
  assert.equal(requestIdFrom(new Headers({ "x-request-id": REQUEST })), REQUEST);
  const generated = requestIdFrom(new Headers({ "x-request-id": 'not-a-uuid"} {"admin":true' }));
  assert.match(generated, /^[0-9a-f-]{36}$/);
  assert.notEqual(generated, REQUEST);
  assert.match(requestIdFrom(new Headers()), /^[0-9a-f-]{36}$/);
});
