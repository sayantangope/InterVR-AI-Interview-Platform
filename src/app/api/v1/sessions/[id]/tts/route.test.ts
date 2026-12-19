import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { UsageLedger } from "@/models";
import { idParams, jsonRequest, seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
  process.env.UNREAL_SPEECH_API_KEY = "test-key";
});
after(stopTestDb);

const speak = async (sessionId: string, body: object) =>
  (await import("./route")).POST(jsonRequest(`/api/v1/sessions/${sessionId}/tts`, body), idParams(sessionId));

test("another user's session is a 403 and the provider is never called", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => { throw new Error("Must not fetch"); });
  const theirs = await seedSession("user_b");
  assert.equal((await speak(String(theirs._id), { text: "Hello" })).status, 403);
  assert.equal(fetch.mock.callCount(), 0);
});

test("synthesised speech is recorded in the ledger by character count", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response(new Uint8Array([73, 68, 51])));
  const s = await seedSession("user_a");
  assert.equal((await speak(String(s._id), { text: "Hello there" })).status, 200);
  const row = await UsageLedger.findOne({ kind: "tts" }).lean();
  assert.deepEqual(
    [row!.userId, row!.provider, row!.unit, row!.units, String(row!.sessionId)],
    ["user_a", "unrealspeech", "characters", 11, String(s._id)],
  );
  assert.ok(row!.costUsd > 0);
});

test("a provider failure is not recorded", async (t) => {
  t.mock.method(globalThis, "fetch", async () => new Response("no", { status: 500 }));
  const s = await seedSession("user_a");
  assert.equal((await speak(String(s._id), { text: "Hello there" })).status, 502);
  assert.equal(await UsageLedger.countDocuments({}), 0);
});

test("the voice comes from the session's interviewer, not from the request", async (t) => {
  const sent: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    sent.push(JSON.parse(options.body as string).VoiceId);
    return new Response(new Uint8Array([73, 68, 51]));
  });
  const s = await seedSession("user_a"); // seeded with the male interviewer
  const res = await speak(String(s._id), { text: "Welcome.", interviewer: "female" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "audio/mpeg");
  assert.deepEqual(sent, ["am_michael"]);
});
