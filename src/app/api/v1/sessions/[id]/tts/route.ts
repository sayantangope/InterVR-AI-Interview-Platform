import { NextResponse } from "next/server";
import { withRoute, readJson } from "@/lib/api/route";
import { requireSessionOwner } from "@/lib/auth/guards";
import { enforceRateLimit } from "@/lib/rate-limit";
import { ttsSchema } from "@/modules/speech/schemas";
import { streamTts } from "@/modules/speech/service";

/** Streams the interviewer's voice. The interviewer comes from the session, not the request. */
export const POST = withRoute<{ id: string }>(
  "sessions.tts",
  async (req, { params }) => {
    const { userId, session } = await requireSessionOwner(params.id);
    await enforceRateLimit("tts", userId);
    const input = ttsSchema.parse(await readJson(req));
    // Forward bytes as they arrive instead of buffering the provider's stream.
    const audio = await streamTts({ text: input.text, interviewer: session.interviewer }, req.signal, {
      userId,
      sessionId: params.id,
    });
    return new NextResponse(audio, {
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store", "X-Speech-Provider": "unrealspeech" },
    });
  },
  { sessionParam: "id" },
);
