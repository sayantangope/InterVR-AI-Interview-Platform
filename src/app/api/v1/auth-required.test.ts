import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { NextRequest } from "next/server";
import { getRequest, idParams, jsonRequest, noParams } from "@/test/fixtures";
import { startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

// P4/P11: no route is usable without signing in (health and signed webhooks aside).
const env = mockRouteEnv();
before(async () => {
  await startTestDb();
  env.signInAs(null);
});
after(stopTestDb);

const SESSION = "507f1f77bcf86cd799439011";

test("me/progress answers 401 signed out", async () => {
  const { GET } = await import("./me/progress/route");
  assert.equal((await GET(getRequest("/api/v1/me/progress"), noParams)).status, 401);
});

test("stt, tts (session and session-less), integrity-events, complete and parse answer 401 signed out", async () => {
  const form = new FormData();
  form.set("audio", new File([new Uint8Array([1, 2, 3])], "a.webm", { type: "audio/webm" }));
  const stt = await import("./sessions/[id]/stt/route");
  assert.equal((await stt.POST(new NextRequest("http://localhost/x", { method: "POST", body: form }), idParams(SESSION))).status, 401);

  const sessionTts = await import("./sessions/[id]/tts/route");
  assert.equal((await sessionTts.POST(jsonRequest("/x", { text: "hello" }), idParams(SESSION))).status, 401);

  const tts = await import("./speech/tts/route");
  assert.equal((await tts.GET(getRequest("/x"), noParams)).status, 401);
  assert.equal((await tts.POST(jsonRequest("/x", { text: "hello" }), noParams)).status, 401);

  const events = await import("./sessions/[id]/integrity-events/route");
  assert.equal((await events.POST(jsonRequest("/x", { events: [] }), idParams(SESSION))).status, 401);

  const complete = await import("./sessions/[id]/complete/route");
  assert.equal((await complete.POST(jsonRequest("/x", {}), idParams(SESSION))).status, 401);
  const status = await import("./sessions/[id]/status/route");
  assert.equal((await status.GET(getRequest("/x"), idParams(SESSION))).status, 401);

  const parse = await import("./resumes/[id]/parse/route");
  assert.equal((await parse.POST(jsonRequest("/x", {}), idParams(SESSION))).status, 401);
});

test("me/consents answers 401 signed out", async () => {
  const { GET, POST } = await import("./me/consents/route");
  assert.equal((await GET(getRequest("/x"), noParams)).status, 401);
  assert.equal((await POST(jsonRequest("/x", { kind: "terms" }), noParams)).status, 401);
});

test("me/usage answers 401 signed out", async () => {
  const { GET } = await import("./me/usage/route");
  assert.equal((await GET(getRequest("/api/v1/me/usage"), noParams)).status, 401);
});

test("a 401 uses the PRD error envelope", async () => {
  const { GET } = await import("./me/profile/route");
  const res = await GET(getRequest("/api/v1/me/profile"), noParams);
  assert.equal(res.status, 401);
  assert.deepEqual(await res.json(), {
    error: { code: "unauthenticated", message: "Please sign in to continue.", retryable: false },
  });
});
