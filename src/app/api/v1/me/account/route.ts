import { withRoute, readJson } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { accountUpdateSchema } from "@/modules/identity/schemas";
import { updateAccount } from "@/modules/identity/service";

/** Update name / username / password through Clerk's API (our own "account" form). */
export const PATCH = withRoute("me.account.update", async (req) => {
  const { userId } = await requireUser();
  const input = accountUpdateSchema.parse(await readJson(req));
  return ok(await updateAccount(userId, input));
});
