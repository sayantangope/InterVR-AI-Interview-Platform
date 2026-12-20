import { NextResponse } from "next/server";
import { withRoute } from "@/lib/api/route";
import { clearedOauthCookie, OAUTH_COOKIE, sessionCookies } from "@/lib/auth/cookies";
import { safeNext } from "@/lib/auth/redirect";
import { clientKey, publicOrigin } from "@/lib/auth/request";
import { applyCookies } from "@/lib/auth/response";
import { getEnv } from "@/lib/env";
import { enforceRateLimit } from "@/lib/rate-limit";
import { googleFinish } from "@/modules/auth/service";

/**
 * Google (through Cognito) sends the browser back here with a one-time code. On success the
 * same httpOnly session cookies as email sign-in are set; on any failure the person lands on
 * /login with a generic message (the reason is never put in the URL).
 */
export const GET = withRoute("auth.google.callback", async (req) => {
  await enforceRateLimit("auth", clientKey(req.headers, "google-cb"));
  const secure = getEnv().NODE_ENV === "production";
  const origin = publicOrigin(req.headers);
  const q = req.nextUrl.searchParams;
  const fail = () => applyCookies(NextResponse.redirect(`${origin}/login?error=google`, 302), [clearedOauthCookie(secure)]);
  if (q.get("error")) return fail(); // the person cancelled at Google, or Google refused
  try {
    const { tokens, next } = await googleFinish(req.headers, { code: q.get("code"), state: q.get("state") }, req.cookies.get(OAUTH_COOKIE)?.value);
    return applyCookies(NextResponse.redirect(`${origin}${safeNext(next)}`, 302), [...sessionCookies(tokens, secure), clearedOauthCookie(secure)]);
  } catch {
    return fail();
  }
});
