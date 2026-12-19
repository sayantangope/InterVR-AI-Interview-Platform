import { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { requireUser, toErrorResponse } from "@/lib/auth/guards";
import { AppError } from "@/lib/errors";
import { INTERVIEWERS, isInterviewerId, normalizeInterviewer } from "@/lib/interviewer/profiles";

export async function GET() {
  try {
    await requireUser();
  } catch (error) {
    return toErrorResponse(error);
  }
  return NextResponse.json({ provider: "unrealspeech", configured: Boolean(getEnv().UNREAL_SPEECH_API_KEY) }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest) {
  try {
    await requireUser();
    const { text, voice, interviewer } = await request.json();
    if (typeof text !== "string" || !text.trim() || text.length > 1000) {
      return NextResponse.json({ error: "TTS requires 1–1000 characters of text." }, { status: 400 });
    }
    if (interviewer !== undefined && !isInterviewerId(interviewer)) {
      return NextResponse.json({ error: "Choose a male or female interviewer." }, { status: 400 });
    }
    const apiKey = getEnv().UNREAL_SPEECH_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "Dedicated voice is unavailable: UNREAL_SPEECH_API_KEY is not configured." }, { status: 503 });
    }

    const response = await fetch("https://api.v8.unrealspeech.com/stream", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        // v8 uses Kokoro voice IDs; the old v7 "Dan" voice returns HTTP 400.
        Text: text.trim(), VoiceId: voice || INTERVIEWERS[normalizeInterviewer(interviewer)].voice, Bitrate: "192k", Speed: "0", Pitch: "1", Codec: "libmp3lame",
      }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
    });
    if (!response.ok || !response.body) {
      console.error("[TTS] Unreal Speech request failed:", response.status);
      return NextResponse.json({ error: `Dedicated voice request failed (${response.status}).` }, { status: 502 });
    }
    // Forward bytes as they arrive instead of buffering the provider's stream.
    return new NextResponse(response.body, {
      headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store", "X-Speech-Provider": "unrealspeech" },
    });
  } catch (error) {
    if (error instanceof AppError) return toErrorResponse(error);
    console.error("[TTS] Request failed:", error);
    return NextResponse.json({ error: "Dedicated voice request failed or timed out." }, { status: 502 });
  }
}
