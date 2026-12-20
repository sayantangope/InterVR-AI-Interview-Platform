import { withRoute } from "@/lib/api/route";
import { COOKIE, clearedCookies } from "@/lib/auth/cookies";
import { applyCookies } from "@/lib/auth/response";
import { getEnv } from "@/lib/env";
import { ok } from "@/lib/errors";
import { logout } from "@/modules/auth/service";

/** Signs out this browser: revokes the refresh token and clears the cookies. Works even if already signed out. */
export const POST = withRoute("auth.logout", async (req) => {
  await logout(req.cookies.get(COOKIE.refresh)?.value);
  return applyCookies(ok({ signedOut: true }), clearedCookies(getEnv().NODE_ENV === "production"));
});
