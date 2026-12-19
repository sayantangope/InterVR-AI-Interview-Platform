import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { z } from "zod";
import { stubServerOnly } from "@/test/stub-server-only";

stubServerOnly();

type Call = { maxRetries?: number; messages?: { content: { type: string }[] }[]; prompt?: string; system?: string; abortSignal?: AbortSignal };
const calls: Call[] = [];
let behaviour: () => unknown = () => ({ object: { ok: true }, usage: { inputTokens: 3, outputTokens: 4 } });

mock.module("ai", {
  exports: {
    generateObject: async (args: Call) => {
      calls.push(args);
      return behaviour();
    },
  },
} as unknown as Parameters<typeof mock.module>[1]);
mock.module("@ai-sdk/google", {
  exports: { createGoogleGenerativeAI: () => () => ({}) },
} as unknown as Parameters<typeof mock.module>[1]);

/** A call that never answers and rejects with the signal's reason when aborted (like fetch). */
function hang(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true }));
}
const fast = { sleep: async () => {}, random: () => 0 };
const schema = z.object({ ok: z.boolean() });
const named = (name: string, extra: object = {}) => Object.assign(new Error("x"), { name, ...extra });

test("a text-only request sends system and prompt, and reports model, latency and usage", async () => {
  const { GeminiProvider } = await import("./providers");
  const result = await new GeminiProvider().generateObject({ task: "grade", schema, system: "SYS", prompt: "P" });
  assert.deepEqual(result.object, { ok: true });
  assert.equal(result.model.length > 0, true);
  assert.equal(typeof result.latencyMs, "number");
  assert.deepEqual(result.usage, { inputTokens: 3, outputTokens: 4 });
  assert.equal(calls.at(-1)!.system, "SYS");
  assert.equal(calls.at(-1)!.prompt, "P");
  assert.equal(calls.at(-1)!.messages, undefined);
});

test("files become file parts after the text part", async () => {
  const { GeminiProvider } = await import("./providers");
  await new GeminiProvider().generateObject({
    task: "grade", schema,
    prompt: "extract",
    files: [{ data: Buffer.from("%PDF-"), mediaType: "application/pdf" }],
  });
  const parts = calls.at(-1)!.messages![0].content;
  assert.deepEqual(parts.map((p) => p.type), ["text", "file"]);
  assert.equal(calls.at(-1)!.prompt, undefined);
});

test("every call gets a deadline, even without timeoutMs", async () => {
  const { GeminiProvider } = await import("./providers");
  await new GeminiProvider().generateObject({ task: "grade", schema, prompt: "p" });
  assert.ok(calls.at(-1)!.abortSignal instanceof AbortSignal);
  assert.equal(calls.at(-1)!.abortSignal!.aborted, false);
});

test("hitting the deadline throws AiTimeoutError and is not retried", async () => {
  const { GeminiProvider } = await import("./providers");
  const { AiTimeoutError } = await import("@/lib/model-output");
  behaviour = () => hang(calls.at(-1)!.abortSignal!);
  const before = calls.length;
  await assert.rejects(new GeminiProvider(fast).generateObject({ task: "grade", schema, prompt: "p", timeoutMs: 15 }), AiTimeoutError);
  assert.equal(calls.length - before, 1);
});

test("a caller-side cancel is not reported as a timeout", async () => {
  const { GeminiProvider } = await import("./providers");
  const { AiTimeoutError } = await import("@/lib/model-output");
  const ctrl = new AbortController();
  behaviour = () => hang(calls.at(-1)!.abortSignal!);
  const run = new GeminiProvider(fast).generateObject({ task: "grade", schema, prompt: "p", signal: ctrl.signal });
  setTimeout(() => ctrl.abort(), 10);
  await assert.rejects(run, (e: Error) => !(e instanceof AiTimeoutError));
});

test("unusable model output becomes a ModelOutputError without the provider's text", async () => {
  const { GeminiProvider } = await import("./providers");
  const { ModelOutputError } = await import("@/lib/model-output");
  for (const name of ["AI_NoObjectGeneratedError", "AI_TypeValidationError", "AI_JSONParseError"]) {
    behaviour = () => {
      throw named(name, { text: "candidate resume text" });
    };
    await assert.rejects(
      new GeminiProvider().generateObject({ task: "grade", schema, prompt: "p" }),
      (e: Error) => e instanceof ModelOutputError && !e.message.includes("candidate"),
    );
  }
});

test("provider errors such as a 429 pass through untouched so routes can map them", async () => {
  const { GeminiProvider } = await import("./providers");
  const rateLimited = named("AI_APICallError", { statusCode: 429 });
  behaviour = () => {
    throw rateLimited;
  };
  await assert.rejects(new GeminiProvider(fast).generateObject({ task: "grade", schema, prompt: "p" }), (e) => e === rateLimited);
});

test("a 5xx is retried with the SDK's own retries switched off, then succeeds", async () => {
  const { GeminiProvider } = await import("./providers");
  let n = 0;
  behaviour = () => {
    if (++n < 3) throw named("AI_APICallError", { statusCode: 503 });
    return { object: { ok: true }, usage: {} };
  };
  const before = calls.length;
  const result = await new GeminiProvider(fast).generateObject({ task: "grade", schema, prompt: "p" });
  assert.deepEqual(result.object, { ok: true });
  assert.equal(calls.length - before, 3);
  assert.ok(calls.slice(before).every((c) => c.maxRetries === 0));
});

test("maxRetries: 0 fails fast on a 5xx (grading); a 4xx is never retried", async () => {
  const { GeminiProvider } = await import("./providers");
  const before = calls.length;
  behaviour = () => {
    throw named("AI_APICallError", { statusCode: 503 });
  };
  await assert.rejects(new GeminiProvider(fast).generateObject({ task: "grade", schema, prompt: "p", maxRetries: 0 }));
  assert.equal(calls.length - before, 1);
  behaviour = () => {
    throw named("AI_APICallError", { statusCode: 400 });
  };
  await assert.rejects(new GeminiProvider(fast).generateObject({ task: "grade", schema, prompt: "p" }));
  assert.equal(calls.length - before, 2);
});

test("getLLMProvider rejects an unknown provider and defaults to gemini", async () => {
  const { getLLMProvider } = await import("./providers");
  process.env.LLM_PROVIDER = "not-a-provider";
  assert.throws(() => getLLMProvider(), /Unknown LLM provider/);
  delete process.env.LLM_PROVIDER;
  assert.equal(getLLMProvider().name, "gemini");
});

// ── ResilientProvider: breaker + fallback ────────────────────────────────────
type Fake = { name: string; model: string; calls: number; generateObject: (r: unknown) => Promise<unknown> };
const fake = (name: string, impl: () => unknown): Fake => {
  const f: Fake = {
    name,
    model: `${name}-model`,
    calls: 0,
    generateObject: async () => {
      f.calls++;
      return impl();
    },
  };
  return f;
};
const ok = (model: string) => () => ({ object: { ok: true }, model, latencyMs: 1, usage: {} });
const down = () => {
  throw named("AI_APICallError", { statusCode: 503 });
};
const req = { task: "grade" as const, schema, prompt: "p" };

test("a transient failure falls back to the next provider and reports which model answered", async () => {
  const { ResilientProvider } = await import("./providers");
  const a = fake("a", down);
  const b = fake("b", ok("b-model"));
  const r = new ResilientProvider([a, b] as never);
  const result = await r.generateObject(req);
  assert.equal(result.model, "b-model");
  assert.deepEqual([a.calls, b.calls], [1, 1]);
});

test("unusable output and 4xx errors do not fall back or count against the breaker", async () => {
  const { ResilientProvider } = await import("./providers");
  const { ModelOutputError } = await import("@/lib/model-output");
  const a = fake("a", () => {
    throw new ModelOutputError();
  });
  const b = fake("b", ok("b-model"));
  const r = new ResilientProvider([a, b] as never);
  for (let i = 0; i < 8; i++) await assert.rejects(r.generateObject(req), ModelOutputError);
  assert.equal(b.calls, 0);
  assert.equal(a.calls, 8, "the breaker never opened");
});

test("after 5 failures the breaker opens: later calls skip the provider and fail fast with AiUnavailableError", async () => {
  const { ResilientProvider } = await import("./providers");
  const { CircuitBreaker } = await import("./breaker");
  const { AiUnavailableError } = await import("@/lib/model-output");
  const clock = { t: 0 };
  const a = fake("a", down);
  const r = new ResilientProvider([a] as never, () => new CircuitBreaker({ now: () => clock.t }));
  for (let i = 0; i < 5; i++) await assert.rejects(r.generateObject(req), (e) => (e as { statusCode?: number }).statusCode === 503);
  await assert.rejects(r.generateObject(req), AiUnavailableError);
  assert.equal(a.calls, 5, "the sixth call never reached the provider");

  // After the cooldown a probe goes through; success closes the breaker again.
  clock.t += 30_000;
  const healthy = fake("a", ok("a-model"));
  (a as Fake).generateObject = healthy.generateObject;
  assert.equal((await r.generateObject(req)).model, "a-model");
  assert.equal((await r.generateObject(req)).model, "a-model");
});

test("with the primary's breaker open, calls go straight to the fallback", async () => {
  const { ResilientProvider } = await import("./providers");
  const a = fake("a", down);
  const b = fake("b", ok("b-model"));
  const r = new ResilientProvider([a, b] as never);
  for (let i = 0; i < 6; i++) await r.generateObject(req);
  assert.equal(a.calls, 5);
  assert.equal(b.calls, 6);
});

test("when every provider fails, the last provider error is thrown", async () => {
  const { ResilientProvider } = await import("./providers");
  const a = fake("a", down);
  const r = new ResilientProvider([a, fake("b", down)] as never);
  await assert.rejects(r.generateObject(req), (e) => (e as { statusCode?: number }).statusCode === 503);
});

test("LLM_FALLBACK_PROVIDERS is read, duplicates are ignored and unknown names are rejected", async () => {
  const { getLLMProvider, resetLLMProviderForTests } = await import("./providers");
  resetLLMProviderForTests();
  process.env.LLM_FALLBACK_PROVIDERS = "gemini, nope";
  assert.throws(() => getLLMProvider(), /Unknown LLM provider "nope"/);
  process.env.LLM_FALLBACK_PROVIDERS = "gemini";
  assert.equal(getLLMProvider().name, "gemini");
  delete process.env.LLM_FALLBACK_PROVIDERS;
  resetLLMProviderForTests();
});
