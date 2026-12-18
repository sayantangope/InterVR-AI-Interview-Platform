import { NextRequest, NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { requireUser, toErrorResponse } from "@/lib/auth/guards";

export async function POST(request: NextRequest) {
    try {
        // Identity comes from the Clerk session, never from the request body.
        const { userId } = await requireUser();
        const { sessionId, userName } = await request.json();

        if (!sessionId) {
            return NextResponse.json({ error: "Missing sessionId" }, { status: 400 });
        }

        const apiKey = process.env.LIVEKIT_API_KEY!;
        const apiSecret = process.env.LIVEKIT_API_SECRET!;
        const wsUrl = process.env.LIVEKIT_URL!;

        const roomName = `interview-${sessionId}`;

        const at = new AccessToken(apiKey, apiSecret, {
            identity: userId,
            name: userName || "Candidate",
        });

        at.addGrant({
            room: roomName,
            roomJoin: true,
            canPublish: true,
            canSubscribe: true,
        });

        const token = await at.toJwt();

        return NextResponse.json({
            token,
            wsUrl,
            roomName,
        });
    } catch (error) {
        return toErrorResponse(error);
    }
}
