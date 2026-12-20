import { withRoute, readJson } from "@/lib/api/route";
import { clientKey } from "@/lib/auth/request";
import { ok } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { emailOnlySchema } from "@/modules/auth/schemas";
import { resendCode } from "@/modules/auth/service";

/** Sends a new confirmation code. Answers the same for any address. */
export const POST = withRoute("auth.resend", async (req) => {
  await enforceRateLimit("auth", clientKey(req.headers, "resend"));
  await resendCode(emailOnlySchema.parse(await readJson(req)));
  return ok({ sent: true });
});
