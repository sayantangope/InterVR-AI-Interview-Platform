import { NextResponse } from "next/server";
import { withRoute } from "@/lib/api/route";
import { oauthStateCookie } from "@/lib/auth/cookies";
import { safeNext } from "@/lib/auth/redirect";
import { clientKey, publicOrigin } from "@/lib/auth/request";
import { applyCookies } from "@/lib/auth/response";
import { getEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { googleStart } from "@/modules/auth/service";

/** Starts "Continue with Google": remembers where to land afterwards, then sends the browser to Google via Cognito. */
export const GET = withRoute("auth.google.start", async (req) => {
  await enforceRateLimit("auth", clientKey(req.headers, "google"));
  try {
    const { url, stateCookie } = googleStart(req.headers, safeNext(req.nextUrl.searchParams.get("next")));
    return applyCookies(NextResponse.redirect(url, 302), [oauthStateCookie(stateCookie, getEnv().NODE_ENV === "production")]);
  } catch (err) {
    if (err instanceof AppError && err.code === "google_unavailable") {
      return NextResponse.redirect(`${publicOrigin(req.headers)}/login?error=google_unavailable`, 302);
    }
    throw err;
  }
});
