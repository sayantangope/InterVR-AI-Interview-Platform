import { NextResponse, type NextRequest } from "next/server";
import { getCognito } from "@/lib/auth/cognito";
import { clearedCookies, COOKIE, sessionCookies } from "@/lib/auth/cookies";
import { applyCookies } from "@/lib/auth/response";
import { resolveSession, type SessionResult } from "@/lib/auth/session.core";
import { getTokenVerifier } from "@/lib/auth/tokens";

// Next 16 uses proxy.ts (middleware.ts is deprecated). It does three things:
//  1. Silently renews an expired access token with the refresh token (the only place that can
//     set cookies before a page renders), and forwards the new cookies to this same request.
//  2. Sends signed-out visitors of the pages below to /login (with ?next=).
//  3. Sends signed-in visitors of the landing page to the dashboard.
// API routes are not redirected: each one uses the guards in src/lib/auth/guards.ts and answers
// JSON 401/403/404. The onboardingCompleted redirect is done in server layouts
// (src/lib/auth/page-guards.ts) because it reads MongoDB.
const PROTECTED = ["/dashboard", "/progress", "/interview", "/report", "/profile", "/onboarding"];
const isProtectedPage = (path: string) => PROTECTED.some((p) => path === p || path.startsWith(`${p}/`));

export default async function proxy(req: NextRequest) {
  const access = req.cookies.get(COOKIE.access)?.value;
  const refresh = req.cookies.get(COOKIE.refresh)?.value;
  // Without a cookie there is nothing to verify, so public pages never touch Cognito or the environment.
  const session: SessionResult = access
    ? await resolveSession({ access, refresh }, { verify: getTokenVerifier(), refresh: (p) => getCognito().refresh(p) })
    : { userId: null };

  const secure = process.env.NODE_ENV === "production";
  const finish = (res: NextResponse) => {
    if (session.renewed) applyCookies(res, sessionCookies(session.renewed, secure));
    else if (session.clear) applyCookies(res, clearedCookies(secure));
    return res;
  };

  const { pathname, search } = req.nextUrl;
  if (!session.userId && isProtectedPage(pathname)) {
    const login = new URL("/login", req.url);
    login.searchParams.set("next", pathname + search);
    return finish(NextResponse.redirect(login));
  }
  if (session.userId && pathname === "/") return finish(NextResponse.redirect(new URL("/dashboard", req.url)));

  // Let the page or route see the renewed (or cleared) cookies in this very request.
  if (session.renewed) {
    req.cookies.set(COOKIE.access, session.renewed.accessToken);
    if (session.renewed.refreshToken) req.cookies.set(COOKIE.refresh, session.renewed.refreshToken);
  } else if (session.clear) {
    req.cookies.delete(COOKIE.access);
    req.cookies.delete(COOKIE.refresh);
  }
  return finish(NextResponse.next({ request: { headers: req.headers } }));
}

export const config = {
  matcher: [
    // Skip Next internals and static files, unless found in search params.
    "/((?!_next|ingest|monitoring|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|glb|wasm)).*)",
    "/(api|trpc)(.*)",
  ],
};
