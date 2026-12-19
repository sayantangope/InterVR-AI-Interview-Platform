import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateCostUsd, RATES } from "./pricing";

test("LLM cost is input and output tokens at their own per-million rates", () => {
  const { inputPerMillion: i, outputPerMillion: o } = RATES.llm.gemini.default;
  const { costUsd, known } = estimateCostUsd({
    kind: "llm", provider: "gemini", model: "any-model", inputTokens: 2_000, outputTokens: 500,
  });
  assert.equal(known, true);
  assert.equal(costUsd, Math.round(((2_000 * i + 500 * o) / 1e6) * 1e6) / 1e6);
});

test("missing token counts cost nothing but the provider is still known", () => {
  assert.deepEqual(estimateCostUsd({ kind: "llm", provider: "gemini" }), { costUsd: 0, known: true });
});

test("STT is billed per audio hour, TTS per million characters", () => {
  assert.equal(estimateCostUsd({ kind: "stt", provider: "assemblyai", audioSeconds: 3600 }).costUsd, RATES.stt.assemblyai.perHour);
  assert.equal(
    estimateCostUsd({ kind: "tts", provider: "unrealspeech", characters: 1_000_000 }).costUsd,
    RATES.tts.unrealspeech.perMillionCharacters,
  );
});

test("an unpriced provider costs 0 and is flagged as unknown", () => {
  for (const call of [
    { kind: "llm", provider: "bedrock" },
    { kind: "stt", provider: "transcribe", audioSeconds: 10 },
    { kind: "tts", provider: "polly", characters: 10 },
  ] as const) {
    assert.deepEqual(estimateCostUsd(call), { costUsd: 0, known: false });
  }
});

test("negative or non-finite quantities never produce a negative cost", () => {
  assert.equal(estimateCostUsd({ kind: "tts", provider: "unrealspeech", characters: -5 }).costUsd, 0);
  assert.equal(estimateCostUsd({ kind: "stt", provider: "assemblyai", audioSeconds: Number.NaN }).costUsd, 0);
});
