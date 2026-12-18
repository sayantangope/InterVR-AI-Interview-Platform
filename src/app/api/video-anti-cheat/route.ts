import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOwner, toErrorResponse } from "@/lib/auth/guards";
import { insertEvents } from "@/modules/integrity/repo";

const bodySchema = z.object({
  sessionId: z.string(),
  timestamp: z.number().int().positive().max(8_640_000_000_000_000),
  yaw: z.number().finite(),
  pitch: z.number().finite(),
  gazeX: z.number().finite(),
  gazeY: z.number().finite(),
});

/**
 * Receives gaze/head-pose snapshots from the client hook. The thresholds are
 * re-checked here (the client's own flags are ignored) and flagged snapshots
 * are stored as integrity events for the report (P13).
 */
export async function POST(req: NextRequest) {
  try {
    const body = bodySchema.parse(await req.json().catch(() => null));
    const { userId } = await requireSessionOwner(body.sessionId);

    const YAW_THRESHOLD = 15;
    const PITCH_THRESHOLD = 12;
    const GAZE_EDGE = 0.15;

    const serverIsLookingAway =
      Math.abs(body.yaw) > YAW_THRESHOLD || Math.abs(body.pitch) > PITCH_THRESHOLD;
    const serverIsGazeOffCenter =
      body.gazeX < GAZE_EDGE ||
      body.gazeX > 1 - GAZE_EDGE ||
      body.gazeY < GAZE_EDGE ||
      body.gazeY > 1 - GAZE_EDGE;
    const serverIsFlagged = serverIsLookingAway || serverIsGazeOffCenter;

    if (serverIsFlagged) {
      const round = (n: number) => Math.round(n * 100) / 100;
      await insertEvents(userId, body.sessionId, [
        {
          type: serverIsLookingAway ? "gaze_away" : "gaze_off_center",
          payload: {
            yaw: round(body.yaw),
            pitch: round(body.pitch),
            gazeX: round(body.gazeX),
            gazeY: round(body.gazeY),
          },
          clientTs: new Date(body.timestamp),
        },
      ]);
    }

    return NextResponse.json({
      received: true,
      serverValidation: {
        isFlagged: serverIsFlagged,
        isLookingAway: serverIsLookingAway,
        isGazeOffCenter: serverIsGazeOffCenter,
      },
    });
  } catch (error) {
    return toErrorResponse(error);
  }
}
