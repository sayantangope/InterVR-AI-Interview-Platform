import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { NextRequest } from "next/server";
import { UsageLedger } from "@/models";
import { idParams, seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();
const transcript = "I would use a reducer.";
let failWith: Error | null = null;
mock.module("@/lib/interview/transcription", {
  exports: {
    transcribeAudio: async () => {
      if (failWith) throw failWith;
      return { text: transcript, audioSeconds: 12.5 };
    },
  },
} as unknown as Parameters<typeof mock.module>[1]);

before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
  failWith = null;
  process.env.ASSEMBLYAI_API_KEY = "test-key";
});
after(stopTestDb);

const send = async (sessionId: string, audio: File | null) => {
  const form = new FormData();
  if (audio) form.set("audio", audio);
  return (await import("./route")).POST(new NextRequest("http://localhost/x", { method: "POST", body: form }), idParams(sessionId));
};
const clip = (bytes = 3) => new File([new Uint8Array(bytes)], "a.webm", { type: "audio/webm" });

test("another user's session is a 403", async () => {
  const theirs = await seedSession("user_b");
  assert.equal((await send(String(theirs._id), clip())).status, 403);
});

test("a missing or empty recording is a 400", async () => {
  const s = await seedSession("user_a");
  assert.equal((await send(String(s._id), null)).status, 400);
  assert.equal((await send(String(s._id), clip(0))).status, 400);
});

test("returns the transcript with timing", async () => {
  const s = await seedSession("user_a");
  const res = await send(String(s._id), clip());
  assert.equal(res.status, 200);
  const { data } = await res.json();
  assert.equal(data.transcript, "I would use a reducer.");
  assert.equal(data.provider, "assemblyai");
  assert.match(res.headers.get("server-timing") ?? "", /^transcription;dur=\d+$/);
});

test("a transcription is recorded in the ledger by audio seconds; a failed one is not", async () => {
  const s = await seedSession("user_a");
  await send(String(s._id), clip());
  const row = await UsageLedger.findOne({ kind: "stt" }).lean();
  assert.deepEqual(
    [row!.userId, row!.provider, row!.unit, row!.units, String(row!.sessionId)],
    ["user_a", "assemblyai", "audio_seconds", 12.5, String(s._id)],
  );
  assert.ok(row!.costUsd > 0);

  await UsageLedger.deleteMany({});
  failWith = new Error("boom");
  await send(String(s._id), clip());
  assert.equal(await UsageLedger.countDocuments({}), 0);
});

test("a missing provider key is a clear 503 and a provider failure a retryable 502 without details", async () => {
  const s = await seedSession("user_a");
  delete process.env.ASSEMBLYAI_API_KEY;
  const unconfigured = await send(String(s._id), clip());
  assert.equal(unconfigured.status, 503);
  assert.equal((await unconfigured.json()).error.code, "stt_unconfigured");

  process.env.ASSEMBLYAI_API_KEY = "test-key";
  failWith = new Error("upstream said: secret internal detail");
  const failed = await send(String(s._id), clip());
  assert.equal(failed.status, 502);
  const { error } = await failed.json();
  assert.equal(error.retryable, true);
  assert.ok(!JSON.stringify(error).includes("secret internal detail"));
});
