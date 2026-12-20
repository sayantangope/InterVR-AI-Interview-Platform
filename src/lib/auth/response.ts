import type { NextResponse } from "next/server";
import type { CookieSpec } from "./cookies";

/** Writes the session cookies onto a response (they are never in a response body). */
export function applyCookies<T extends NextResponse>(response: T, cookies: CookieSpec[]): T {
  for (const c of cookies) response.cookies.set(c.name, c.value, c.options);
  return response;
}
