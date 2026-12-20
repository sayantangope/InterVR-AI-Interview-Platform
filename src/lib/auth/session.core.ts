import type { AuthTokens } from "./cognito.core";

export type TokenCheck =
  | { status: "valid"; userId: string; username: string }
  | { status: "expired" | "invalid" };
export type TokenVerifier = (accessToken: string) => Promise<TokenCheck>;

export interface SessionCookies {
  access?: string;
  refresh?: string;
}

export interface SessionResult {
  userId: string | null;
  /** New tokens to store: only after a successful silent refresh. */
  renewed?: AuthTokens;
  /** The cookies are dead (expired and not renewable): clear them. */
  clear?: boolean;
}

/** The `username` claim of a JWT without checking it. Only used to compute Cognito's SECRET_HASH for a refresh; Cognito checks the refresh token itself. */
export function unverifiedUsername(token: string): string | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as { username?: unknown };
    return typeof payload.username === "string" && payload.username ? payload.username : null;
  } catch {
    return null;
  }
}

/**
 * Who is signed in, given the cookies. A valid access token wins. An expired one
 * is renewed once with the refresh token. Anything else is signed out; the
 * userId only ever comes from a token whose signature we verified.
 */
export async function resolveSession(
  cookies: SessionCookies,
  deps: {
    verify: TokenVerifier;
    refresh: (p: { username: string; refreshToken: string }) => Promise<AuthTokens>;
  },
): Promise<SessionResult> {
  if (!cookies.access) return { userId: null };

  const checked = await deps.verify(cookies.access);
  if (checked.status === "valid") return { userId: checked.userId };
  if (checked.status === "invalid" || !cookies.refresh) return { userId: null, clear: true };

  const username = unverifiedUsername(cookies.access);
  if (!username) return { userId: null, clear: true };
  try {
    const renewed = await deps.refresh({ username, refreshToken: cookies.refresh });
    const again = await deps.verify(renewed.accessToken);
    if (again.status !== "valid") return { userId: null, clear: true };
    return { userId: again.userId, renewed };
  } catch {
    return { userId: null, clear: true }; // refresh token revoked or expired: sign in again
  }
}
