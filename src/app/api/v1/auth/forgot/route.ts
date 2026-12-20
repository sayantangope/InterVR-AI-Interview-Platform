import { withRoute, readJson } from "@/lib/api/route";
import { clientKey } from "@/lib/auth/request";
import { ok } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { emailOnlySchema } from "@/modules/auth/schemas";
import { forgotPassword } from "@/modules/auth/service";

/** Starts a password reset (emails a code). Answers the same for any address. */
export const POST = withRoute("auth.forgot", async (req) => {
  await enforceRateLimit("auth", clientKey(req.headers, "forgot"));
  await forgotPassword(emailOnlySchema.parse(await readJson(req)));
  return ok({ sent: true });
});
