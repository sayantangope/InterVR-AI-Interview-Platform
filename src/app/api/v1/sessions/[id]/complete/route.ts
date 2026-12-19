import { withRoute } from "@/lib/api/route";
import { requireSessionOwner } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { completeSession } from "@/modules/reporting/service";

/** Ends the interview and generates the report (inline for now; a queued 202 comes with the job queue). */
export const POST = withRoute<{ id: string }>(
  "sessions.complete",
  async (_req, { params }) => {
    const { userId, session } = await requireSessionOwner(params.id);
    return ok(await completeSession(userId, session));
  },
  { sessionParam: "id" },
);
