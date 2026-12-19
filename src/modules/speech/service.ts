import "server-only";
import { getEnv } from "@/lib/env";
import { AppError, unavailable } from "@/lib/errors";
import { transcribeAudio } from "@/lib/interview/transcription";
import { INTERVIEWERS, normalizeInterviewer } from "@/lib/interviewer/profiles";
import { MOCK_TRANSCRIPT } from "@/lib/ai/mock-fixtures";
import { silentMp3 } from "@/lib/ai/mock-audio";
import { log } from "@/lib/logger";
import { recordSttUsage, recordTtsUsage } from "../billing/service";
import type { TtsInput } from "./schemas";

/** Whether the dedicated interviewer voice is configured (the UI falls back to the browser voice if not). */
export function ttsStatus() {
  const env = getEnv();
  if (env.AI_MOCKS) return { provider: "mock" as const, configured: true };
  return { provider: "unrealspeech" as const, configured: Boolean(env.UNREAL_SPEECH_API_KEY) };
}

interface UsageContext {
  userId: string;
  /** Set for interview audio; absent for the interviewer preview. */
  sessionId?: string;
}

/** Streams the interviewer's voice (mp3) as the provider produces it. */
export async function streamTts(
  input: TtsInput,
  signal: AbortSignal,
  usage: UsageContext,
): Promise<ReadableStream<Uint8Array>> {
  if (getEnv().AI_MOCKS) {
    await recordTtsUsage(usage.userId, "mock", input.text.length, { sessionId: usage.sessionId });
    return new Response(silentMp3() as BodyInit).body!;
  }
  const apiKey = getEnv().UNREAL_SPEECH_API_KEY;
  if (!apiKey) {
    throw unavailable("Dedicated voice is unavailable: UNREAL_SPEECH_API_KEY is not configured.", "tts_unconfigured");
  }
  let response: Response;
  try {
    response = await fetch("https://api.v8.unrealspeech.com/stream", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        // v8 uses Kokoro voice IDs; the old v7 "Dan" voice returns HTTP 400.
        Text: input.text,
        VoiceId: INTERVIEWERS[normalizeInterviewer(input.interviewer)].voice,
        Bitrate: "192k",
        Speed: "0",
        Pitch: "1",
        Codec: "libmp3lame",
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
  } catch {
    throw new AppError(502, "tts_failed", "Dedicated voice request failed or timed out.", true);
  }
  if (!response.ok || !response.body) {
    log().warn({ providerStatus: response.status }, "unreal speech request failed");
    throw new AppError(502, "tts_failed", `Dedicated voice request failed (${response.status}).`, true);
  }
  // The provider bills by characters sent, once it has accepted the request.
  await recordTtsUsage(usage.userId, "unrealspeech", input.text.length, { sessionId: usage.sessionId });
  return response.body;
}

/** Transcribes a recorded answer. The recording is never logged. */
export async function transcribe(audio: File, signal: AbortSignal, usage: Required<UsageContext>) {
  if (getEnv().AI_MOCKS) {
    await recordSttUsage(usage.userId, "mock", 1, { sessionId: usage.sessionId, latencyMs: 1 });
    return { transcript: MOCK_TRANSCRIPT, provider: "mock" as const, durationMs: 1 };
  }
  const apiKey = getEnv().ASSEMBLYAI_API_KEY;
  if (!apiKey) {
    throw unavailable("API transcription is unavailable: ASSEMBLYAI_API_KEY is not configured.", "stt_unconfigured");
  }
  const started = performance.now();
  try {
    const { text: transcript, audioSeconds } = await transcribeAudio(audio, apiKey, signal);
    const durationMs = Math.round(performance.now() - started);
    log().info({ provider: "assemblyai", durationMs }, "transcription completed");
    if (!audioSeconds) log().warn({ provider: "assemblyai" }, "transcription reported no audio duration");
    await recordSttUsage(usage.userId, "assemblyai", audioSeconds, { sessionId: usage.sessionId, latencyMs: durationMs });
    return { transcript, provider: "assemblyai" as const, durationMs };
  } catch {
    if (signal.aborted) {
      throw new AppError(
        504,
        "stt_timeout",
        "Transcription took too long. Your recording is saved; retry or record again.",
        true,
      );
    }
    throw new AppError(502, "stt_failed", "Transcription failed. Please retry.", true);
  }
}
