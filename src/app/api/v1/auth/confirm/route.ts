import { withRoute, readJson } from "@/lib/api/route";
import { clientKey } from "@/lib/auth/request";
import { ok } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { confirmSchema } from "@/modules/auth/schemas";
import { confirmSignUp } from "@/modules/auth/service";

/** Confirms the emailed code. The person then signs in. */
export const POST = withRoute("auth.confirm", async (req) => {
  await enforceRateLimit("auth", clientKey(req.headers, "confirm"));
  await confirmSignUp(confirmSchema.parse(await readJson(req)));
  return ok({ confirmed: true });
});
