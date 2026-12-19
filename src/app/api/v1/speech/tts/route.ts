import { NextResponse } from "next/server";
import { withRoute, readJson } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { ttsSchema } from "@/modules/speech/schemas";
import { streamTts, ttsStatus } from "@/modules/speech/service";

/** Voice configuration check (used before an interview and by the interviewer preview). */
export const GET = withRoute("speech.tts.status", async () => {
  await requireUser();
  return ok(ttsStatus(), { headers: { "Cache-Control": "no-store" } });
});

/** Session-less TTS for the interviewer preview page. Interviews use /sessions/{id}/tts. */
export const POST = withRoute("speech.tts", async (req) => {
  const { userId } = await requireUser();
  await enforceRateLimit("tts", userId);
  const input = ttsSchema.parse(await readJson(req));
  const audio = await streamTts(input, req.signal, { userId });
  return new NextResponse(audio, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store", "X-Speech-Provider": "unrealspeech" },
  });
});
