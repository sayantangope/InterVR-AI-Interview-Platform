import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Types } from "mongoose";
import { UsageLedger } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

mockRouteEnv();
before(startTestDb);
beforeEach(async () => {
  await clearTestDb();
  delete process.env.QUOTA_ENABLED;
});
after(stopTestDb);

const sid = () => String(new Types.ObjectId());
const llmResult = { provider: "gemini", model: "gemini-x", latencyMs: 420, usage: { inputTokens: 1000, outputTokens: 200 } };

test("an LLM call is stored with provider, tokens, latency and an estimated cost", async () => {
  const { recordLlmUsage } = await import("./service");
  const session = sid();
  await recordLlmUsage("user_a", "grade", llmResult, { sessionId: session });
  const row = await UsageLedger.findOne({}).lean();
  assert.equal(row!.userId, "user_a");
  assert.equal(row!.kind, "llm");
  assert.equal(row!.operation, "grade");
  assert.equal(row!.provider, "gemini");
  assert.equal(row!.model, "gemini-x");
  assert.equal(row!.unit, "tokens");
  assert.equal(row!.units, 1200);
  assert.equal(row!.inputTokens, 1000);
  assert.equal(row!.outputTokens, 200);
  assert.equal(row!.latencyMs, 420);
  assert.equal(String(row!.sessionId), session);
  assert.ok(row!.costUsd > 0);
});

test("STT is stored in audio seconds and TTS in characters", async () => {
  const { recordSttUsage, recordTtsUsage } = await import("./service");
  await recordSttUsage("user_a", "assemblyai", 90, { sessionId: sid(), latencyMs: 800 });
  await recordTtsUsage("user_a", "unrealspeech", 250);
  const stt = await UsageLedger.findOne({ kind: "stt" }).lean();
  const tts = await UsageLedger.findOne({ kind: "tts" }).lean();
  assert.deepEqual([stt!.unit, stt!.units, stt!.operation], ["audio_seconds", 90, "stt"]);
  assert.ok(stt!.costUsd > 0);
  assert.deepEqual([tts!.unit, tts!.units, tts!.operation], ["characters", 250, "tts"]);
  assert.equal(tts!.sessionId, undefined);
  assert.ok(tts!.costUsd > 0);
});

test("a provider without a price is still recorded, at cost 0", async () => {
  const { recordLlmUsage } = await import("./service");
  await recordLlmUsage("user_a", "report", { ...llmResult, provider: "bedrock" });
  assert.equal((await UsageLedger.findOne({}).lean())!.costUsd, 0);
});

test("a ledger failure never breaks the request", async (t) => {
  const { recordLlmUsage } = await import("./service");
  t.mock.method(UsageLedger, "create", async () => {
    throw new Error("db down");
  });
  await recordLlmUsage("user_a", "grade", llmResult); // resolves
  assert.equal(await UsageLedger.countDocuments({}), 0);
});

test("the 4th interview in a month is refused and leaves no row; other users are unaffected", async () => {
  const { reserveInterview } = await import("./service");
  for (let i = 0; i < 3; i++) await reserveInterview("user_a", "free", sid());
  await assert.rejects(
    reserveInterview("user_a", "free", sid()),
    (e: { status?: number; code?: string; message?: string; retryable?: boolean }) =>
      e.status === 429 && e.code === "quota_exceeded" && /all 3 interviews/.test(e.message ?? "") && e.retryable === false,
  );
  assert.equal(await UsageLedger.countDocuments({ userId: "user_a", kind: "interview" }), 3);
  await reserveInterview("user_b", "free", sid());
});

test("interviews from earlier months do not count", async () => {
  const { reserveInterview, getQuota } = await import("./service");
  const longAgo = new Date(Date.now() - 70 * 86_400_000);
  await UsageLedger.collection.insertMany(
    [1, 2, 3].map(() => ({ userId: "user_a", kind: "interview", provider: "intervr", units: 1, costUsd: 0, createdAt: longAgo })),
  );
  await reserveInterview("user_a", "free", sid());
  assert.equal((await getQuota("user_a", "free")).used, 1);
});

test("pro is never refused, and QUOTA_ENABLED=false skips the check", async () => {
  const { reserveInterview } = await import("./service");
  for (let i = 0; i < 5; i++) await reserveInterview("user_p", "pro", sid());
  process.env.QUOTA_ENABLED = "false";
  for (let i = 0; i < 5; i++) await reserveInterview("user_f", "free", sid());
  assert.equal(await UsageLedger.countDocuments({ kind: "interview" }), 10);
});

test("releaseInterview undoes a reservation and only for its owner", async () => {
  const { reserveInterview, releaseInterview, getQuota } = await import("./service");
  const id = await reserveInterview("user_a", "free", sid());
  await releaseInterview("user_b", id);
  assert.equal((await getQuota("user_a", "free")).used, 1);
  await releaseInterview("user_a", id);
  assert.equal((await getQuota("user_a", "free")).remaining, 3);
});
