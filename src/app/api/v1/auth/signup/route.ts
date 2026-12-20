import { withRoute, readJson } from "@/lib/api/route";
import { clientKey } from "@/lib/auth/request";
import { ok } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { signUpSchema } from "@/modules/auth/schemas";
import { signUp } from "@/modules/auth/service";

/** Creates an unconfirmed account; Cognito emails a 6-digit code to confirm it. */
export const POST = withRoute("auth.signup", async (req) => {
  await enforceRateLimit("auth", clientKey(req.headers, "signup"));
  await signUp(signUpSchema.parse(await readJson(req)));
  return ok({ next: "verify" }, { status: 201 });
});
