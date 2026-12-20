/**
 * Where to go after signing in. Only a path on this site is accepted: anything
 * else (another host, `//host`, `/\host`, a scheme) falls back to the dashboard,
 * so a crafted ?next= link cannot send someone elsewhere after they sign in.
 */
export function safeNext(next: string | null | undefined, fallback = "/dashboard"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\") || /[\u0000-\u001f]/.test(next)) {
    return fallback;
  }
  return next;
}
