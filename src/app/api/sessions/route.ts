import { NextRequest, NextResponse } from "next/server";
import { requireUser, toErrorResponse } from "@/lib/auth/guards";
import { connectDb } from "@/lib/db";
import { createSession, listSessions } from "@/modules/interview-session/repo";
import { createSessionSchema } from "@/modules/interview-session/schemas";
import { toClientSessionListItem } from "@/modules/interview-session/serializers";
import { listReportsForSessions } from "@/modules/reporting/repo";

/** Create a session. The server sets status 'pending' and no questions (P15). */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await requireUser();
    const input = createSessionSchema.parse(await req.json().catch(() => null));
    await connectDb();
    const session = await createSession(userId, {
      topic: input.topics.join(", "),
      difficulty: input.difficulty,
      duration: input.duration,
      tone: input.tone,
      interviewer: input.interviewer,
    });
    return NextResponse.json({ sessionId: String(session._id) }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}

/** The user's 10 most recent sessions, each with its report score if there is one. */
export async function GET() {
  try {
    const { userId } = await requireUser();
    await connectDb();
    const sessions = await listSessions(userId, 10);
    const reports = await listReportsForSessions(
      userId,
      sessions.map((s) => s._id),
    );
    const bySession = new Map(reports.map((r) => [String(r.sessionId), r]));
    return NextResponse.json({
      sessions: sessions.map((s) => toClientSessionListItem(s, bySession.get(String(s._id)) ?? null)),
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
