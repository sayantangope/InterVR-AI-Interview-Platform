import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { UsageLedger } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

mockRouteEnv();
before(async () => {
  process.env.AI_MOCKS = "true";
  await startTestDb();
});
beforeEach(clearTestDb);
after(async () => {
  delete process.env.AI_MOCKS;
  await stopTestDb();
});

test("mock voice: the status says it is configured and the stream is silent MP3, billed to provider 'mock' at no cost", async () => {
  const { streamTts, ttsStatus } = await import("./service");
  assert.deepEqual(ttsStatus(), { provider: "mock", configured: true });

  const stream = await streamTts({ text: "Hello there", interviewer: "male" } as never, new AbortController().signal, { userId: "user_a" });
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  assert.ok(bytes.length > 4000);
  assert.deepEqual([bytes[0], bytes[1]], [0xff, 0xfb]);

  const row = await UsageLedger.findOne({ userId: "user_a" }).lean();
  assert.equal(row!.provider, "mock");
  assert.equal(row!.kind, "tts");
  assert.equal(row!.costUsd, 0);
});

test("mock transcription returns a fixed transcript and needs no AssemblyAI key", async () => {
  const { transcribe } = await import("./service");
  const result = await transcribe(new File([new Uint8Array([1, 2, 3])], "a.webm", { type: "audio/webm" }), new AbortController().signal, {
    userId: "user_a",
    sessionId: "507f1f77bcf86cd799439011",
  });
  assert.equal(result.provider, "mock");
  assert.match(result.transcript, /mock transcript/i);
  assert.equal((await UsageLedger.findOne({ userId: "user_a" }).lean())!.kind, "stt");
});
