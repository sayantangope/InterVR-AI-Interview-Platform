import { withRoute } from "@/lib/api/route";
import { requireSessionOwner } from "@/lib/auth/guards";
import { badRequest, ok } from "@/lib/errors";
import { transcribe } from "@/modules/speech/service";

export const maxDuration = 40;

export const POST = withRoute<{ id: string }>(
  "sessions.stt",
  async (req, { params }) => {
    const { userId } = await requireSessionOwner(params.id);
    const audio = (await req.formData().catch(() => null))?.get("audio");
    if (!(audio instanceof File) || !audio.size) throw badRequest("Missing or empty audio recording.");
    const signal = AbortSignal.any([req.signal, AbortSignal.timeout(30_000)]);
    const result = await transcribe(audio, signal, { userId, sessionId: params.id });
    return ok(result, { headers: { "Server-Timing": `transcription;dur=${result.durationMs}` } });
  },
  { sessionParam: "id" },
);
