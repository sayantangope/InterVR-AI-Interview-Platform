import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { NextRequest } from "next/server";
import { makeFakeCognito } from "@/test/fake-cognito";
import { mockRouteEnv } from "@/test/route-mocks";

mockRouteEnv();
const fake = makeFakeCognito();
const sub = fake.addConfirmedUser("a@example.com", "Passw0rdOK");

const jwt = (p: object) => `h.${Buffer.from(JSON.stringify(p)).toString("base64url")}.s`;
const fresh = jwt({ sub, username: sub, state: "fresh" });
const stale = jwt({ sub, username: sub, state: "stale" });

// A verifier standing in for aws-jwt-verify: "fresh" is valid, "stale" expired, anything else forged.
const verify = async (t: string) => {
  let state: string | undefined;
  try {
    state = (JSON.parse(Buffer.from(t.split(".")[1] ?? "", "base64url").toString("utf8")) as { state?: string }).state;
  } catch {
    state = undefined; // not a JWT at all
  }
  return state === "fresh" ? ({ status: "valid", userId: sub, username: sub } as const) : state === "stale" ? ({ status: "expired" } as const) : ({ status: "invalid" } as const);
};
const stub = (specifier: string, exports: Record<string, unknown>) =>
  mock.module(specifier, { exports } as unknown as Parameters<typeof mock.module>[1]);
stub("@/lib/auth/tokens", { getTokenVerifier: () => verify });
// The fake's refresh hands back a "fresh" access token for the right refresh token.
stub("@/lib/auth/cognito", {
  getCognito: () => ({
    ...fake.api,
    refresh: async (p: { username: string; refreshToken: string }) => {
      if (p.refreshToken !== "refresh-" + sub) throw new Error("NotAuthorizedException");
      return { accessToken: fresh, idToken: "id" };
    },
  }),
});

const run = async (path: string, cookie?: string) => {
  const { default: proxy } = await import("./proxy");
  return proxy(new NextRequest(`http://localhost${path}`, { headers: cookie ? { cookie } : {} }));
};

test("a signed-out visitor of a protected page is sent to /login with ?next=", async () => {
  for (const path of ["/dashboard", "/interview/abc", "/onboarding", "/report/1", "/profile", "/progress"]) {
    const res = await run(path);
    assert.equal(res.status, 307);
    assert.equal(new URL(res.headers.get("location")!).pathname, "/login");
    assert.equal(new URL(res.headers.get("location")!).searchParams.get("next"), path);
  }
});

test("public pages and API routes pass through without a cookie", async () => {
  for (const path of ["/", "/login", "/privacy", "/api/v1/me/profile", "/api/health"]) {
    const res = await run(path);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get("location"), null);
  }
});

test("a valid session reaches protected pages, and the landing page goes to the dashboard", async () => {
  assert.equal((await run("/dashboard", `iv_access=${fresh}`)).status, 200);
  const landing = await run("/", `iv_access=${fresh}`);
  assert.equal(new URL(landing.headers.get("location")!).pathname, "/dashboard");
});

test("an expired token is renewed: new cookie on the response and forwarded to this request", async () => {
  const res = await run("/dashboard", `iv_access=${stale}; iv_refresh=refresh-${sub}`);
  assert.equal(res.status, 200);
  const set = res.headers.getSetCookie().find((c) => c.startsWith("iv_access="))!;
  assert.ok(set.includes(fresh) && /HttpOnly/i.test(set));
  assert.ok(res.headers.get("x-middleware-request-cookie")?.includes(fresh), "downstream sees the new token");
  assert.ok(!res.headers.get("x-middleware-request-cookie")?.includes(stale));
});

test("a forged token, or an expired one with a refused refresh, is signed out and the cookies are cleared", async () => {
  const forged = await run("/dashboard", "iv_access=forged; iv_refresh=x");
  assert.equal(forged.status, 307);
  assert.equal(forged.headers.getSetCookie().filter((c) => /Max-Age=0/i.test(c)).length, 2);

  const refused = await run("/api/v1/me/profile", `iv_access=${stale}; iv_refresh=revoked`);
  assert.equal(refused.status, 200); // the API route itself answers 401 (no session)
  assert.equal(refused.headers.getSetCookie().filter((c) => /Max-Age=0/i.test(c)).length, 2);
  assert.ok(!refused.headers.get("x-middleware-request-cookie")?.includes("iv_access"));
});
