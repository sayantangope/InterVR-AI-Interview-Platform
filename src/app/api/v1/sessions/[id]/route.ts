import { withRoute } from "@/lib/api/route";
import { requireSessionOwner } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { toSessionView } from "@/modules/interview-session/service";
import { getReportIdForSession } from "@/modules/reporting/service";

export const GET = withRoute<{ id: string }>(
  "sessions.get",
  async (_req, { params }) => {
    const { userId, session } = await requireSessionOwner(params.id);
    return ok({ session: toSessionView(session, await getReportIdForSession(userId, params.id)) });
  },
  { sessionParam: "id" },
);
