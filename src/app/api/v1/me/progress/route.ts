import { withRoute } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { getProgress } from "@/modules/analytics/service";

/** Score trend per topic, weak areas and history for the signed-in user. The user comes from the session, never the request. */
export const GET = withRoute("me.progress", async () => {
  const { userId } = await requireUser();
  return ok(await getProgress(userId), { headers: { "Cache-Control": "no-store" } });
});
