import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { NextRequest } from "next/server";
import { decodeOAuthState } from "@/lib/auth/oauth.core";
import { noParams } from "@/test/fixtures";
import { mockRouteEnv } from "@/test/route-mocks";

mockRouteEnv();
let verdict: { status: string; userId?: string; username?: string } = { status: "valid", userId: "sub-google", username: "Google_1" };
mock.module("@/lib/auth/tokens", { exports: { getTokenVerifier: () => async () => verdict } } as unknown as Parameters<typeof mock.module>[1]);

const realFetch = globalThis.fetch;
let tokenCalls: { url: string; body: URLSearchParams }[] = [];
let tokenAnswer: { ok: boolean; body: unknown } = { ok: true, body: { access_token: "ACCESS", id_token: "ID", refresh_token: "REFRESH" } };
beforeEach(() => {
  verdict = { status: "valid", userId: "sub-google", username: "Google_1" };
  tokenCalls = [];
  tokenAnswer = { ok: true, body: { access_token: "ACCESS", id_token: "ID", refresh_token: "REFRESH" } };
  globalThis.fetch = (async (url: string, init: { body: string }) => {
    tokenCalls.push({ url, body: new URLSearchParams(init.body) });
    return { ok: tokenAnswer.ok, json: async () => tokenAnswer.body };
  }) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const HOST = { host: "localhost:3000" };
const start = async (qs = "") => (await import("./route")).GET(new NextRequest(`http://localhost:3000/api/v1/auth/google${qs}`, { headers: HOST }), noParams);
const callback = async (qs: string, cookie?: string) =>
  (await import("./callback/route")).GET(
    new NextRequest(`http://localhost:3000/api/v1/auth/google/callback${qs}`, { headers: { ...HOST, ...(cookie ? { cookie: `iv_oauth=${cookie}` } : {}) } }),
    noParams,
  );
const cookieValue = (res: Response, name: string) => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0].slice(name.length + 1);

test("start: redirects to Google through Cognito with PKCE and our callback, and sets a short-lived httpOnly state cookie", async () => {
  const res = await start("?next=/progress");
  assert.equal(res.status, 302);
  const url = new URL(res.headers.get("location")!);
  assert.equal(url.host, "auth.example.test");
  assert.equal(url.searchParams.get("identity_provider"), "Google");
  assert.equal(url.searchParams.get("redirect_uri"), "http://localhost:3000/api/v1/auth/google/callback");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const header = res.headers.getSetCookie().find((c) => c.startsWith("iv_oauth="))!;
  assert.match(header, /HttpOnly/i);
  assert.match(header, /SameSite=lax/i);
  assert.match(header, /Max-Age=600/);
  const saved = decodeOAuthState(cookieValue(res, "iv_oauth"))!;
  assert.equal(saved.state, url.searchParams.get("state"));
  assert.equal(saved.next, "/progress");
});

test("start: a foreign ?next= falls back to the dashboard (no open redirect)", async () => {
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example"]) {
    const res = await start(`?next=${encodeURIComponent(bad)}`);
    assert.equal(decodeOAuthState(cookieValue(res, "iv_oauth"))!.next, "/dashboard", bad);
  }
});

test("callback: with the matching state it trades the code (with the PKCE verifier), sets the session cookies and lands on the saved page", async () => {
  const started = await start("?next=/progress");
  const stateCookie = cookieValue(started, "iv_oauth")!;
  const saved = decodeOAuthState(stateCookie)!;

  const res = await callback(`?code=abc&state=${saved.state}`, stateCookie);
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "http://localhost:3000/progress");
  assert.equal(tokenCalls.length, 1);
  assert.equal(tokenCalls[0].body.get("code"), "abc");
  assert.equal(tokenCalls[0].body.get("code_verifier"), saved.verifier);
  const cookies = res.headers.getSetCookie().join("\n");
  assert.match(cookies, /iv_access=ACCESS;[^\n]*HttpOnly/i);
  assert.match(cookies, /iv_refresh=REFRESH;[^\n]*HttpOnly/i);
  assert.match(cookies, /iv_oauth=;/); // the one-time state is spent
  assert.ok(!(res.headers.get("location") ?? "").includes("ACCESS")); // tokens never travel in a URL
});

test("callback: a wrong or missing state, or no cookie, signs no one in and never calls Cognito", async () => {
  const stateCookie = cookieValue(await start(), "iv_oauth")!;
  for (const [qs, cookie] of [
    ["?code=abc&state=forged", stateCookie],
    ["?code=abc", stateCookie],
    ["?state=x", stateCookie],
    [`?code=abc&state=${decodeOAuthState(stateCookie)!.state}`, undefined],
  ] as const) {
    const res = await callback(qs, cookie);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "http://localhost:3000/login?error=google");
    assert.ok(!res.headers.getSetCookie().some((c) => c.startsWith("iv_access=") && !c.startsWith("iv_access=;")));
  }
  assert.equal(tokenCalls.length, 0);
});

test("callback: cancelled at Google, a rejected code, or an unverifiable token all end on /login with a generic error", async () => {
  const stateCookie = cookieValue(await start(), "iv_oauth")!;
  const state = decodeOAuthState(stateCookie)!.state;

  const cancelled = await callback(`?error=access_denied&state=${state}`, stateCookie);
  assert.equal(cancelled.headers.get("location"), "http://localhost:3000/login?error=google");

  tokenAnswer = { ok: false, body: { error: "invalid_grant" } };
  const rejected = await callback(`?code=abc&state=${state}`, stateCookie);
  assert.equal(rejected.headers.get("location"), "http://localhost:3000/login?error=google");

  tokenAnswer = { ok: true, body: { access_token: "FORGED", id_token: "I" } };
  verdict = { status: "invalid" };
  const forged = await callback(`?code=abc&state=${state}`, stateCookie);
  assert.equal(forged.headers.get("location"), "http://localhost:3000/login?error=google");
  assert.ok(!forged.headers.getSetCookie().some((c) => c.startsWith("iv_access=FORGED")));
});
