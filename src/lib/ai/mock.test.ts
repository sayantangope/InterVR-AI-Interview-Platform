import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { parseEnv } from "@/lib/env.core";
import { stubServerOnly } from "@/test/stub-server-only";
import { silentMp3 } from "./mock-audio";

stubServerOnly();

const base = {
  MONGODB_URI: "mongodb://x/db",
  COGNITO_USER_POOL_ID: "ap-south-1_test",
  COGNITO_CLIENT_ID: "client-id",
  COGNITO_CLIENT_SECRET: "client-secret",
};

afterEach(() => {
  delete process.env.AI_MOCKS;
});

test("every task's canned reply passes the real output schema, so fixtures cannot drift", async () => {
  const { MockProvider } = await import("./mock");
  const schemas = await import("./schemas");
  const cases = [
    ["questions", schemas.questionSetSchema],
    ["grade", schemas.gradingSchema],
    ["code_analysis", schemas.codeAnalysisSchema],
    ["report", schemas.reportSchema],
    ["resume_parse", schemas.parsedResumeSchema],
  ] as const;
  const mock = new MockProvider();
  for (const [task, schema] of cases) {
    const result = await mock.generateObject({ task, schema: schema as never, prompt: "ignored" });
    assert.equal(result.provider, "mock", task);
    assert.ok(result.object, task);
  }
});

test("the canned questions cover the longest interview and avoid the code editor", async () => {
  const { MockProvider } = await import("./mock");
  const { questionSetSchema } = await import("./schemas");
  const { object } = await new MockProvider().generateObject({ task: "questions", schema: questionSetSchema, prompt: "x" });
  assert.ok(object.questions.length >= 15);
  assert.ok(object.questions.every((q) => q.category !== "coding"));
});

test("the canned grade is a clean pass with no follow-up, so one typed answer moves on", async () => {
  const { MockProvider } = await import("./mock");
  const { gradingSchema } = await import("./schemas");
  const { object } = await new MockProvider().generateObject({ task: "grade", schema: gradingSchema, prompt: "x" });
  assert.equal(object.needs_followup, false);
  assert.ok(object.overall_score > 5);
});

test("a reply that does not fit the caller's schema is rejected, like a real provider", async () => {
  const { MockProvider } = await import("./mock");
  const { z } = await import("zod");
  await assert.rejects(new MockProvider().generateObject({ task: "grade", schema: z.object({ nope: z.string() }), prompt: "x" }));
});

test("getLLMProvider returns the mock only when AI_MOCKS is on", async () => {
  const { getLLMProvider, resetLLMProviderForTests } = await import("./providers");
  resetLLMProviderForTests();
  assert.equal(getLLMProvider().name, "gemini");
  resetLLMProviderForTests();
  process.env.AI_MOCKS = "true";
  assert.equal(getLLMProvider().name, "mock");
  delete process.env.AI_MOCKS;
  resetLLMProviderForTests();
});

test("AI_MOCKS is off by default, allowed in development and test, and refused in production", () => {
  assert.equal(parseEnv(base).AI_MOCKS, false);
  assert.equal(parseEnv({ ...base, AI_MOCKS: "true", NODE_ENV: "development" }).AI_MOCKS, true);
  assert.equal(parseEnv({ ...base, AI_MOCKS: "true", NODE_ENV: "test" }).AI_MOCKS, true);
  assert.throws(() => parseEnv({ ...base, AI_MOCKS: "true", NODE_ENV: "production" }), /AI_MOCKS/);
  assert.equal(parseEnv({ ...base, AI_MOCKS: "false", NODE_ENV: "production" }).AI_MOCKS, false);
});

test("the silent audio is whole MP3 frames that each start with a sync word", () => {
  const audio = silentMp3(20);
  assert.equal(audio.length, 417 * 20);
  for (let f = 0; f < 20; f++) {
    assert.equal(audio[f * 417], 0xff);
    assert.equal(audio[f * 417 + 1], 0xfb);
  }
});
