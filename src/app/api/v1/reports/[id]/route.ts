import { withRoute } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { getReportView } from "@/modules/reporting/service";

export const GET = withRoute<{ id: string }>("reports.get", async (_req, { params }) => {
  const { userId } = await requireUser();
  return ok(await getReportView(userId, params.id));
});
