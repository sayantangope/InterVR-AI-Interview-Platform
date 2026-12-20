import { withRoute, readJson } from "@/lib/api/route";
import { clientKey } from "@/lib/auth/request";
import { ok } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { resetSchema } from "@/modules/auth/schemas";
import { resetPassword } from "@/modules/auth/service";

/** Sets a new password with the emailed code. The person then signs in. */
export const POST = withRoute("auth.reset", async (req) => {
  await enforceRateLimit("auth", clientKey(req.headers, "reset"));
  await resetPassword(resetSchema.parse(await readJson(req)));
  return ok({ reset: true });
});
