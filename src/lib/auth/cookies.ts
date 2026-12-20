import type { AuthTokens } from "./cognito.core";

/** httpOnly cookie names. Only our own routes and the proxy ever write them. */
export const COOKIE = { access: "iv_access", refresh: "iv_refresh" } as const;

const DAY = 60 * 60 * 24;

export interface CookieSpec {
  name: string;
  value: string;
  options: { httpOnly: true; secure: boolean; sameSite: "lax"; path: "/"; maxAge: number };
}

const spec = (name: string, value: string, maxAge: number, secure: boolean): CookieSpec => ({
  name,
  value,
  options: { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge },
});

/**
 * Cookies to set after sign-in or refresh. The access cookie lives as long as the
 * token (1 day, see infra/lib/auth-stack.ts); the refresh cookie 30 days. The id
 * token is not kept: the person's email and name come from Cognito's GetUser when needed.
 * A refresh response carries no new refresh token, so that cookie is left alone.
 */
export function sessionCookies(tokens: AuthTokens, secure: boolean): CookieSpec[] {
  return [
    spec(COOKIE.access, tokens.accessToken, DAY, secure),
    ...(tokens.refreshToken ? [spec(COOKIE.refresh, tokens.refreshToken, 30 * DAY, secure)] : []),
  ];
}

/** Name of the short-lived cookie that carries the Google sign-in's state, PKCE verifier and return path. */
export const OAUTH_COOKIE = "iv_oauth";

/** Lives 10 minutes: long enough to sign in at Google, gone soon after. SameSite=Lax still sends it on the redirect back. */
export const oauthStateCookie = (value: string, secure: boolean): CookieSpec => spec(OAUTH_COOKIE, value, 600, secure);
export const clearedOauthCookie = (secure: boolean): CookieSpec => spec(OAUTH_COOKIE, "", 0, secure);

/** Expires both (sign-out, or a refresh that failed). */
export const clearedCookies = (secure: boolean): CookieSpec[] =>
  Object.values(COOKIE).map((name) => spec(name, "", 0, secure));
