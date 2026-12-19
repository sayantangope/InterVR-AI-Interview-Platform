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

const fast = { sleep: async () => {}, random: () => 0 };
const schema = z.object({ ok: z.boolean() });
const named = (name: string, extra: object = {}) => Object.assign(new Error("x"), { name, ...extra });

test("a text-only request sends system and prompt, and reports model, latency and usage", async () => {
  const { GeminiProvider } = await import("./providers");
  const result = await new GeminiProvider().generateObject({ schema, system: "SYS", prompt: "P" });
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
    schema,
    prompt: "extract",
    files: [{ data: Buffer.from("%PDF-"), mediaType: "application/pdf" }],
  });
  const parts = calls.at(-1)!.messages![0].content;
  assert.deepEqual(parts.map((p) => p.type), ["text", "file"]);
  assert.equal(calls.at(-1)!.prompt, undefined);
});

test("a timeout produces an abort signal; none is set without one", async () => {
  const { GeminiProvider } = await import("./providers");
  await new GeminiProvider().generateObject({ schema, prompt: "p", timeoutMs: 5_000 });
  assert.ok(calls.at(-1)!.abortSignal instanceof AbortSignal);
  await new GeminiProvider().generateObject({ schema, prompt: "p" });
  assert.equal(calls.at(-1)!.abortSignal, undefined);
});

test("unusable model output becomes a ModelOutputError without the provider's text", async () => {
  const { GeminiProvider } = await import("./providers");
  const { ModelOutputError } = await import("@/lib/model-output");
  for (const name of ["AI_NoObjectGeneratedError", "AI_TypeValidationError", "AI_JSONParseError"]) {
    behaviour = () => {
      throw named(name, { text: "candidate resume text" });
    };
    await assert.rejects(
      new GeminiProvider().generateObject({ schema, prompt: "p" }),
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
  await assert.rejects(new GeminiProvider(fast).generateObject({ schema, prompt: "p" }), (e) => e === rateLimited);
});

test("a 5xx is retried with the SDK's own retries switched off, then succeeds", async () => {
  const { GeminiProvider } = await import("./providers");
  let n = 0;
  behaviour = () => {
    if (++n < 3) throw named("AI_APICallError", { statusCode: 503 });
    return { object: { ok: true }, usage: {} };
  };
  const before = calls.length;
  const result = await new GeminiProvider(fast).generateObject({ schema, prompt: "p" });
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
  await assert.rejects(new GeminiProvider(fast).generateObject({ schema, prompt: "p", maxRetries: 0 }));
  assert.equal(calls.length - before, 1);
  behaviour = () => {
    throw named("AI_APICallError", { statusCode: 400 });
  };
  await assert.rejects(new GeminiProvider(fast).generateObject({ schema, prompt: "p" }));
  assert.equal(calls.length - before, 2);
});

test("getLLMProvider rejects an unknown provider and defaults to gemini", async () => {
  const { getLLMProvider } = await import("./providers");
  process.env.LLM_PROVIDER = "not-a-provider";
  assert.throws(() => getLLMProvider(), /Unknown LLM_PROVIDER/);
  delete process.env.LLM_PROVIDER;
  assert.equal(getLLMProvider().name, "gemini");
});
