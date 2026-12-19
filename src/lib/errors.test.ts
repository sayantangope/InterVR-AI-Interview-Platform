import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { InvalidIdError } from "@/lib/ids";
import { AiTimeoutError, AiUnavailableError, ModelOutputError } from "@/lib/model-output";
import { conflict, notFound, ok, rateLimited, toErrorResponse } from "./errors";

async function body(res: Response) {
  return { status: res.status, json: await res.json() };
}

test("AppError keeps its status, code, message and retryable flag", async () => {
  const { status, json } = await body(toErrorResponse(conflict("Already generated.")));
  assert.equal(status, 409);
  assert.deepEqual(json, { error: { code: "conflict", message: "Already generated.", retryable: false } });
  assert.equal((await body(toErrorResponse(rateLimited()))).json.error.retryable, true);
  assert.equal((await body(toErrorResponse(notFound("Gone.")))).status, 404);
});

test("validation and bad-id errors are 400s that echo nothing from the input", async () => {
  const parsed = z.strictObject({ a: z.string() }).safeParse({ a: 1, secret: "s3cr3t" });
  assert.ok(!parsed.success);
  for (const err of [parsed.error, new InvalidIdError()]) {
    const { status, json } = await body(toErrorResponse(err));
    assert.equal(status, 400);
    assert.deepEqual(json, { error: { code: "bad_request", message: "Invalid request.", retryable: false } });
  }
});

test("AI failures are retryable 502/503/504 with fixed messages", async () => {
  const cases: [Error, number, string][] = [
    [new ModelOutputError("raw model text"), 502, "bad_model_output"],
    [new AiUnavailableError("breaker open for gemini"), 503, "ai_unavailable"],
    [new AiTimeoutError("20000ms"), 504, "ai_timeout"],
  ];
  for (const [err, status, code] of cases) {
    const res = await body(toErrorResponse(err));
    assert.equal(res.status, status);
    assert.equal(res.json.error.code, code);
    assert.equal(res.json.error.retryable, true);
    assert.ok(!res.json.error.message.includes(err.message));
  }
});

test("a provider 429 becomes a retryable rate_limited", async () => {
  const res = await body(toErrorResponse(Object.assign(new Error("quota exceeded for key AIza..."), { statusCode: 429 })));
  assert.equal(res.status, 429);
  assert.equal(res.json.error.code, "rate_limited");
  assert.equal(res.json.error.retryable, true);
  assert.ok(!JSON.stringify(res.json).includes("AIza"));
});

test("unknown errors are a generic 500 that never leaks the message", async () => {
  const res = await body(toErrorResponse(new Error("E11000 duplicate key { email: a@b.c }")));
  assert.equal(res.status, 500);
  assert.deepEqual(res.json, {
    error: { code: "internal", message: "Something went wrong. Please try again.", retryable: false },
  });
});

test("ok() wraps data in the success envelope", async () => {
  const res = ok({ id: "1" }, { status: 201 });
  assert.equal(res.status, 201);
  assert.deepEqual(await res.json(), { data: { id: "1" } });
});

test("a rate-limit error with a wait time sets Retry-After (whole seconds, at least 1)", () => {
  assert.equal(toErrorResponse(rateLimited("Slow down.", 12.2)).headers.get("retry-after"), "13");
  assert.equal(toErrorResponse(rateLimited("Slow down.", 0.1)).headers.get("retry-after"), "1");
  assert.equal(toErrorResponse(rateLimited()).headers.get("retry-after"), null);
});
