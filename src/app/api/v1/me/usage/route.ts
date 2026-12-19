import { withRoute } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { getQuota } from "@/modules/billing/service";
import { getPlan } from "@/modules/profile-resume/service";

/** This month's interview quota (what the dashboard shows). The plan comes from the database. */
export const GET = withRoute("me.usage", async () => {
  const { userId } = await requireUser();
  const quota = await getQuota(userId, await getPlan(userId));
  return ok({ quota }, { headers: { "Cache-Control": "no-store" } });
});
