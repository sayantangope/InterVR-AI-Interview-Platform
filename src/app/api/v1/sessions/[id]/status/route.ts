import { withRoute } from "@/lib/api/route";
import { requireSessionOwner } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { getReportStatus } from "@/modules/reporting/service";

/** Lightweight status for polling while the report generates. */
export const GET = withRoute<{ id: string }>(
  "sessions.status",
  async (_req, { params }) => {
    const { userId } = await requireSessionOwner(params.id);
    return ok(await getReportStatus(userId, params.id));
  },
  { sessionParam: "id" },
);
