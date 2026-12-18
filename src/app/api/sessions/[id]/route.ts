import { NextResponse } from "next/server";
import { requireSessionOwner, toErrorResponse } from "@/lib/auth/guards";
import { toClientSession } from "@/modules/interview-session/serializers";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { session } = await requireSessionOwner(id);
    return NextResponse.json({ session: toClientSession(session) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
