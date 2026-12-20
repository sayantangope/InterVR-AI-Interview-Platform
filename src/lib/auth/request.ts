import { forbidden } from "@/lib/errors";

/**
 * CSRF defence for cookie auth, on top of SameSite=Lax: a state-changing request
 * that names an Origin must come from our own host. Requests without an Origin
 * (server-to-server, tests) pass; browsers always send one on cross-site POSTs.
 */
export function assertSameOrigin(headers: Headers): void {
  const origin = headers.get("origin");
  if (!origin) return;
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw forbidden("Request not allowed.");
  }
  if (!host || originHost !== host.split(",")[0].trim()) throw forbidden("Request not allowed.");
}

/**
 * The public origin the browser used (https://host), for redirect URLs. Behind
 * Amplify/CloudFront the original host arrives in x-forwarded-host.
 */
export function publicOrigin(headers: Headers): string {
  const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "").split(",")[0].trim();
  const forwarded = (headers.get("x-forwarded-proto") ?? "").split(",")[0].trim();
  const proto = forwarded || (/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

/** A rate-limit key for people who are not signed in yet: the caller's address plus what they are doing. */
export function clientKey(headers: Headers, action: string): string {
  const ip = (headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || headers.get("x-real-ip") || "unknown";
  return `${action}:${ip}`;
}
