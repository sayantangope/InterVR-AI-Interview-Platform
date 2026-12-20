import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { AuthTokens } from "./cognito.core";

/** PKCE: a one-time secret (verifier) proves the browser that finishes sign-in is the one that started it. */
export function newPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export const newState = (): string => randomBytes(24).toString("base64url");

/** The page Google sends the person back to, via Cognito. Must match an allowed callback URL in the app client exactly. */
export const callbackUrl = (origin: string): string => `${origin}/api/v1/auth/google/callback`;

/** Strips a scheme or trailing slash someone may have pasted into COGNITO_DOMAIN. */
export const cleanDomain = (domain: string): string => domain.replace(/^https?:\/\//, "").replace(/\/+$/, "");

export function authorizeUrl(p: { domain: string; clientId: string; redirectUri: string; state: string; challenge: string }): string {
  const q = new URLSearchParams({
    identity_provider: "Google", // skip Cognito's own page and go straight to Google
    response_type: "code",
    client_id: p.clientId,
    redirect_uri: p.redirectUri,
    scope: "openid email profile",
    state: p.state,
    code_challenge: p.challenge,
    code_challenge_method: "S256",
  });
  return `https://${cleanDomain(p.domain)}/oauth2/authorize?${q}`;
}

export interface OAuthState {
  state: string;
  verifier: string;
  next: string;
}

export const encodeOAuthState = (s: OAuthState): string => Buffer.from(JSON.stringify(s)).toString("base64url");

/** Reads the state cookie back; anything malformed is null. */
export function decodeOAuthState(value: string | undefined): OAuthState | null {
  if (!value) return null;
  try {
    const v = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Partial<OAuthState>;
    if (typeof v.state === "string" && typeof v.verifier === "string" && typeof v.next === "string" && v.state && v.verifier) {
      return { state: v.state, verifier: v.verifier, next: v.next };
    }
  } catch {
    /* fall through */
  }
  return null;
}

export function sameState(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;

/** Trades the one-time code for tokens at Cognito's token endpoint, authenticating as our confidential client. */
export async function exchangeCode(
  p: { domain: string; clientId: string; clientSecret: string; redirectUri: string; code: string; verifier: string },
  fetchImpl: Fetch = fetch as unknown as Fetch,
): Promise<AuthTokens> {
  const res = await fetchImpl(`https://${cleanDomain(p.domain)}/oauth2/token`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      authorization: `Basic ${Buffer.from(`${p.clientId}:${p.clientSecret}`).toString("base64")}`,
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: p.clientId,
      code: p.code,
      redirect_uri: p.redirectUri,
      code_verifier: p.verifier,
    }).toString(),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; id_token?: string; refresh_token?: string };
  if (!res.ok || !body.access_token || !body.id_token) throw new Error("token exchange failed");
  return { accessToken: body.access_token, idToken: body.id_token, refreshToken: body.refresh_token };
}
