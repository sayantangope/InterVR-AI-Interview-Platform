import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Types } from "mongoose";
import { z } from "zod";
import { AiTimeoutError, AiUnavailableError, ModelOutputError } from "@/lib/model-output";
import { AppError, forbidden } from "@/lib/errors";
import { makeGuards, toErrorResponse } from "./guards.core";

const SESSION_ID = new Types.ObjectId().toString();

function guards(opts: { userId: string | null; session?: { userId: string } | null }) {
  let connected = 0;
  const g = makeGuards({
    auth: async () => ({ userId: opts.userId }),
    connect: async () => {
      connected++;
    },
    findSessionById: async () => opts.session ?? null,
  });
  return { ...g, connected: () => connected };
}

async function rejection(p: Promise<unknown>): Promise<AppError> {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof AppError, "expected an AppError");
    return e;
  }
  throw new Error("expected rejection");
}

describe("requireUser", () => {
  it("returns the Clerk user id", async () => {
    assert.deepEqual(await guards({ userId: "user_1" }).requireUser(), { userId: "user_1" });
  });

  it("throws 401 when signed out", async () => {
    const e = await rejection(guards({ userId: null }).requireUser());
    assert.equal(e.status, 401);
    assert.equal(e.code, "unauthenticated");
  });
});

describe("requireSessionOwner", () => {
  it("returns the session for its owner", async () => {
    const session = { userId: "user_1" };
    const out = await guards({ userId: "user_1", session }).requireSessionOwner(SESSION_ID);
    assert.equal(out.userId, "user_1");
    assert.equal(out.session, session);
  });

  it("throws 401 when signed out, before touching the database", async () => {
    const g = guards({ userId: null, session: { userId: "user_1" } });
    const e = await rejection(g.requireSessionOwner(SESSION_ID));
    assert.equal(e.status, 401);
    assert.equal(g.connected(), 0);
  });

  it("throws 403 for another user's session", async () => {
    const e = await rejection(
      guards({ userId: "user_2", session: { userId: "user_1" } }).requireSessionOwner(SESSION_ID),
    );
    assert.equal(e.status, 403);
    assert.equal(e.code, "forbidden");
  });

  it("throws 404 when the session does not exist", async () => {
    const e = await rejection(guards({ userId: "user_1", session: null }).requireSessionOwner(SESSION_ID));
    assert.equal(e.status, 404);
  });

  it("throws 404 for a malformed or non-string id (no query is made)", async () => {
    for (const bad of ["nope", "", undefined, { $ne: null }, 42]) {
      const g = guards({ userId: "user_1", session: { userId: "user_1" } });
      const e = await rejection(g.requireSessionOwner(bad));
      assert.equal(e.status, 404);
      assert.equal(g.connected(), 0);
    }
  });
});

describe("toErrorResponse", () => {
  it("maps AppError to its status and a safe JSON body", async () => {
    const res = toErrorResponse(forbidden("No."));
    assert.equal(res.status, 403);
    assert.deepEqual(await res.json(), { error: "No.", code: "forbidden" });
  });

  it("maps validation errors to 400", async () => {
    const parsed = z.object({ a: z.string() }).safeParse({});
    assert.ok(!parsed.success);
    const res = toErrorResponse(parsed.error);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, "bad_request");
  });

  it("maps unusable model output to 502, not a client error", async () => {
    const res = toErrorResponse(new ModelOutputError());
    assert.equal(res.status, 502);
    assert.equal((await res.json()).code, "bad_model_output");
  });

  it("maps an open circuit breaker to 503 and a provider timeout to 504, with safe messages", async () => {
    const unavailable = toErrorResponse(new AiUnavailableError("internal detail: gemini breaker open"));
    assert.equal(unavailable.status, 503);
    const u = await unavailable.json();
    assert.equal(u.code, "ai_unavailable");
    assert.ok(!JSON.stringify(u).includes("internal detail"));

    const timeout = toErrorResponse(new AiTimeoutError("internal detail"));
    assert.equal(timeout.status, 504);
    const t = await timeout.json();
    assert.equal(t.code, "ai_timeout");
    assert.ok(!JSON.stringify(t).includes("internal detail"));
  });

  it("hides the message of unexpected errors", async () => {
    const original = console.error;
    console.error = () => {};
    try {
      const res = toErrorResponse(new Error("E11000 duplicate key {email: a@b.c}"));
      assert.equal(res.status, 500);
      const body = JSON.stringify(await res.json());
      assert.ok(!body.includes("E11000"));
      assert.ok(!body.includes("a@b.c"));
    } finally {
      console.error = original;
    }
  });
});
