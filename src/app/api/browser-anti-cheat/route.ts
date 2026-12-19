import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSessionOwner, toErrorResponse } from "@/lib/auth/guards";
import { insertEvents } from "@/modules/integrity/repo";

// Events only; the client's own totals/isFlagged are ignored (not even parsed).
// The report's integrity summary is computed on the server from stored events.
const bodySchema = z.object({
    sessionId: z.string(),
    newEvents: z
        .array(
            z.object({
                type: z.enum(["tab_hidden", "tab_visible", "window_blur", "window_focus", "paste"]),
                timestamp: z.number().int().positive().max(8_640_000_000_000_000),
                detail: z.string().max(200).optional(),
            }),
        )
        .max(200),
});

export async function POST(req: NextRequest) {
    try {
        const body = bodySchema.parse(await req.json().catch(() => null));
        const { userId } = await requireSessionOwner(body.sessionId);

        // The client also logs the "came back" events; only the three that
        // count against the candidate are stored.
        const scoring = new Set(["tab_hidden", "window_blur", "paste"]);

        // Insert-only: no read-modify-write of a shared document (P17).
        const stored = await insertEvents(
            userId,
            body.sessionId,
            body.newEvents.filter((e) => scoring.has(e.type)).map((e) => ({
                type: e.type,
                payload: e.detail ? { detail: e.detail.slice(0, 40) } : undefined,
                clientTs: new Date(e.timestamp),
            })),
        );
        return NextResponse.json({ received: true, stored });
    } catch (error) {
        return toErrorResponse(error);
    }
}
