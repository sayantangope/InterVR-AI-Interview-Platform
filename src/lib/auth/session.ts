import "server-only";
import { cookies } from "next/headers";
import { getCognito } from "./cognito";
import { COOKIE } from "./cookies";
import { resolveSession } from "./session.core";
import { getTokenVerifier } from "./tokens";

/**
 * Who is signed in, from the session cookie: a verified Cognito access token, or null.
 * Renewing an expired token happens in the proxy (src/proxy.ts) before the page or
 * route runs, so by here an expired token means signed out.
 */
export async function getSessionUserId(): Promise<string | null> {
  const access = (await cookies()).get(COOKIE.access)?.value;
  const { userId } = await resolveSession(
    { access },
    { verify: getTokenVerifier(), refresh: async () => Promise.reject(new Error("tokens are renewed in the proxy")) },
  );
  return userId;
}

/**
 * The caller's own access token, for Cognito calls made as them (change password, rename).
 * Only meaningful after a guard has verified the session.
 */
export async function getSessionAccessToken(): Promise<string | null> {
  return (await cookies()).get(COOKIE.access)?.value ?? null;
}

/** The signed-in person's email and name straight from Cognito (used once, to create their profile). */
export async function getSessionUserInfo(): Promise<{ email?: string; name?: string }> {
  const access = (await cookies()).get(COOKIE.access)?.value;
  if (!access) return {};
  try {
    return await getCognito().getUser(access);
  } catch {
    return {}; // the profile is created without them; the person can fill the name in onboarding
  }
}
