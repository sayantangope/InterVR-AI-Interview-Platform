import { NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { requireUser, toErrorResponse } from "@/lib/auth/guards";
import { getSession } from "@/modules/interview-session/repo";
import { getReport } from "@/modules/reporting/repo";
import { toClientReport } from "@/modules/reporting/serializers";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { userId } = await requireUser();
    await connectDb();
    // Filtered by userId: someone else's report is indistinguishable from a missing one.
    const report = await (async () => getReport(userId, id))().catch(() => null); // bad id -> not found
    const session = report ? await getSession(userId, String(report.sessionId)) : null;
    if (!report || !session) {
      return NextResponse.json({ error: "Report not found.", code: "not_found" }, { status: 404 });
    }
    return NextResponse.json({
      report: toClientReport(report, session),
      session: { topic: session.topic, difficulty: session.difficulty, duration: session.duration },
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}
