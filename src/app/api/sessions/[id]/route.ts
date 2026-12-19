import { NextResponse } from "next/server";
import { requireSessionOwner, toErrorResponse } from "@/lib/auth/guards";
import { toClientSession } from "@/modules/interview-session/serializers";
import { getReportBySession } from "@/modules/reporting/repo";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { userId, session } = await requireSessionOwner(id);
    const report = await getReportBySession(userId, id);
    return NextResponse.json({ session: toClientSession(session, report ? String(report._id) : null) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
