import { withRoute, readJson } from "@/lib/api/route";
import { clearedCookies } from "@/lib/auth/cookies";
import { requireUser } from "@/lib/auth/guards";
import { applyCookies } from "@/lib/auth/response";
import { connectDb } from "@/lib/db";
import { getEnv } from "@/lib/env";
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
  // The account is gone, so the browser's session cookies are dead weight: clear them.
  return applyCookies(ok({ deleted: true }, { headers: { "Cache-Control": "no-store" } }), clearedCookies(getEnv().NODE_ENV === "production"));
});
