import { withRoute, readJson } from "@/lib/api/route";
import { sessionCookies } from "@/lib/auth/cookies";
import { clientKey } from "@/lib/auth/request";
import { applyCookies } from "@/lib/auth/response";
import { getEnv } from "@/lib/env";
import { ok } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { loginSchema } from "@/modules/auth/schemas";
import { login } from "@/modules/auth/service";

/** Signs in. The tokens go into httpOnly cookies, never into the response body. */
export const POST = withRoute("auth.login", async (req) => {
  await enforceRateLimit("auth", clientKey(req.headers, "login"));
  const tokens = await login(loginSchema.parse(await readJson(req)));
  const secure = getEnv().NODE_ENV === "production";
  return applyCookies(ok({ signedIn: true }), sessionCookies(tokens, secure));
});

