import { withRoute, readJson } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { connectDb } from "@/lib/db";
import { ok } from "@/lib/errors";
import { deleteAccountSchema } from "@/modules/identity/schemas";
import { deleteMyAccount } from "@/modules/identity/service";

/**
 * Delete my account and everything we hold about me (PRD 1.5). Irreversible, so
 * the body must be `{ "confirm": "DELETE" }`.
 */
export const DELETE = withRoute("me.delete", async (req) => {
  const { userId } = await requireUser();
  deleteAccountSchema.parse(await readJson(req));
  await connectDb();
  await deleteMyAccount(userId);
  return ok({ deleted: true }, { headers: { "Cache-Control": "no-store" } });
});
