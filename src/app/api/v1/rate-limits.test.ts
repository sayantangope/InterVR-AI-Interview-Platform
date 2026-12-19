import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { createSession } from "@/modules/interview-session/repo";
import { getRequest, idParams, jsonRequest, noParams } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

const env = mockRouteEnv();

// Upstash is replaced by a limiter we control; `keys` records what was limited.
const limiter = { allow: false, reset: Date.now() + 7_000, keys: [] as string[], fail: false };
class FakeRatelimit {
  static slidingWindow = (requests: number, window: string) => ({ requests, window });
  async limit(key: string) {
    limiter.keys.push(key);
    if (limiter.fail) throw new Error("upstash down");
    return { success: limiter.allow, reset: limiter.reset };
  }
}
const stub = (name: string, exports: Record<string, unknown>) =>
  mock.module(name, { exports } as unknown as Parameters<typeof mock.module>[1]);
stub("@upstash/ratelimit", { Ratelimit: FakeRatelimit });
stub("@upstash/redis", { Redis: class {} });

before(async () => {
  await startTestDb();
  process.env.RATE_LIMIT_ENABLED = "true";
  process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
  process.env.UPSTASH_REDIS_REST_TOKEN = "token";
});
beforeEach(async () => {
  await clearTestDb();
  env.signInAs("user_a");
  Object.assign(limiter, { allow: false, fail: false, keys: [], reset: Date.now() + 7_000 });
});
after(async () => {
  delete process.env.RATE_LIMIT_ENABLED;
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  await stopTestDb();
});

const mk = () =>
  createSession("user_a", { topic: "T", difficulty: "Easy (Intern)", duration: "Short (15m)", tone: "Casual", interviewer: "male" });

async function assertLimited(res: Response) {
  assert.equal(res.status, 429);
  const wait = Number(res.headers.get("retry-after"));
  assert.ok(wait >= 6 && wait <= 7, `Retry-After was ${wait}`);
  assert.equal((await res.json()).error.code, "rate_limited");
}

test("turns and code-analysis: 429 + Retry-After over the grade limit, keyed by the signed-in user", async () => {
  const s = await mk();
  const turns = await import("./sessions/[id]/turns/route");
  await assertLimited(await turns.POST(jsonRequest("/x", { questionIndex: 0, answer: "a" }), idParams(String(s._id))));
  const code = await import("./sessions/[id]/code-analysis/route");
  await assertLimited(await code.POST(jsonRequest("/x", {}), idParams(String(s._id))));
  assert.deepEqual(limiter.keys, ["grade:user_a", "grade:user_a"]);
});

test("both TTS routes: 429 + Retry-After over the TTS limit", async () => {
  const s = await mk();
  const sessionTts = await import("./sessions/[id]/tts/route");
  await assertLimited(await sessionTts.POST(jsonRequest("/x", { text: "hello" }), idParams(String(s._id))));
  const tts = await import("./speech/tts/route");
  await assertLimited(await tts.POST(jsonRequest("/x", { text: "hello" }), noParams));
  assert.deepEqual(limiter.keys, ["tts:user_a", "tts:user_a"]);
});

test("data export: 429 + Retry-After over the hourly export limit, keyed by the signed-in user", async () => {
  const exp = await import("./me/export/route");
  await assertLimited(await exp.GET(getRequest("/api/v1/me/export"), noParams));
  assert.deepEqual(limiter.keys, ["export:user_a"]);
});

test("an Upstash outage fails open: the request reaches its handler", async () => {
  limiter.fail = true;
  const s = await mk();
  const turns = await import("./sessions/[id]/turns/route");
  // Not 429: an invalid body now fails validation (400) instead.
  assert.equal((await turns.POST(jsonRequest("/x", {}), idParams(String(s._id)))).status, 400);
});

test("limits are skipped entirely when RATE_LIMIT_ENABLED is off", async () => {
  process.env.RATE_LIMIT_ENABLED = "false";
  try {
    const s = await mk();
    const turns = await import("./sessions/[id]/turns/route");
    assert.equal((await turns.POST(jsonRequest("/x", {}), idParams(String(s._id)))).status, 400);
    assert.deepEqual(limiter.keys, []);
  } finally {
    process.env.RATE_LIMIT_ENABLED = "true";
  }
});
