import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  authorizeUrl,
  callbackUrl,
  cleanDomain,
  decodeOAuthState,
  encodeOAuthState,
  exchangeCode,
  newPkce,
  newState,
  sameState,
} from "./oauth.core";
import { publicOrigin } from "./request";

test("PKCE: the challenge is the SHA-256 of the verifier, and both are fresh each time", () => {
  const a = newPkce();
  assert.equal(a.challenge, createHash("sha256").update(a.verifier).digest("base64url"));
  assert.notEqual(a.verifier, newPkce().verifier);
  assert.notEqual(newState(), newState());
});

test("the authorize URL goes straight to Google with the code flow, PKCE and exact scopes", () => {
  const url = new URL(authorizeUrl({ domain: "https://auth.example.test/", clientId: "cid", redirectUri: "https://app.test/api/v1/auth/google/callback", state: "st", challenge: "ch" }));
  assert.equal(url.origin + url.pathname, "https://auth.example.test/oauth2/authorize");
  const q = url.searchParams;
  assert.equal(q.get("identity_provider"), "Google");
  assert.equal(q.get("response_type"), "code");
  assert.equal(q.get("scope"), "openid email profile");
  assert.equal(q.get("code_challenge_method"), "S256");
  assert.equal(q.get("redirect_uri"), "https://app.test/api/v1/auth/google/callback");
  assert.equal(cleanDomain("https://x.auth.example.test//"), "x.auth.example.test");
});

test("the state cookie round-trips and anything else decodes to null", () => {
  const s = { state: "abc", verifier: "ver", next: "/dashboard" };
  assert.deepEqual(decodeOAuthState(encodeOAuthState(s)), s);
  for (const bad of [undefined, "", "not-base64-json", Buffer.from("{}").toString("base64url"), Buffer.from(JSON.stringify({ state: "", verifier: "v", next: "/" })).toString("base64url")]) {
    assert.equal(decodeOAuthState(bad), null);
  }
  assert.ok(sameState("abc", "abc"));
  assert.ok(!sameState("abc", "abd") && !sameState("abc", "abcd"));
});

test("the public origin follows forwarded headers, and plain localhost stays http", () => {
  assert.equal(publicOrigin(new Headers({ host: "localhost:3000" })), "http://localhost:3000");
  assert.equal(publicOrigin(new Headers({ host: "internal", "x-forwarded-host": "app.example.com", "x-forwarded-proto": "https" })), "https://app.example.com");
  assert.equal(publicOrigin(new Headers({ host: "app.example.com" })), "https://app.example.com");
  assert.equal(callbackUrl("https://app.example.com"), "https://app.example.com/api/v1/auth/google/callback");
});

test("exchangeCode sends the code with the verifier as the confidential client and returns the tokens", async () => {
  let seen: { url: string; headers: Record<string, string>; body: URLSearchParams } | null = null;
  const tokens = await exchangeCode(
    { domain: "auth.example.test", clientId: "cid", clientSecret: "sec", redirectUri: "https://app/cb", code: "the-code", verifier: "the-verifier" },
    async (url, init) => {
      seen = { url, headers: init.headers, body: new URLSearchParams(init.body) };
      return { ok: true, json: async () => ({ access_token: "A", id_token: "I", refresh_token: "R" }) };
    },
  );
  assert.deepEqual(tokens, { accessToken: "A", idToken: "I", refreshToken: "R" });
  assert.equal(seen!.url, "https://auth.example.test/oauth2/token");
  assert.equal(seen!.headers.authorization, `Basic ${Buffer.from("cid:sec").toString("base64")}`);
  assert.equal(seen!.body.get("grant_type"), "authorization_code");
  assert.equal(seen!.body.get("code_verifier"), "the-verifier");
  assert.equal(seen!.body.get("code"), "the-code");
});

test("exchangeCode fails on a rejected or incomplete answer, without leaking it", async () => {
  const p = { domain: "d", clientId: "c", clientSecret: "s", redirectUri: "r", code: "c", verifier: "v" };
  await assert.rejects(exchangeCode(p, async () => ({ ok: false, json: async () => ({ error: "invalid_grant" }) })), /token exchange failed/);
  await assert.rejects(exchangeCode(p, async () => ({ ok: true, json: async () => ({ access_token: "A" }) })), /token exchange failed/);
  await assert.rejects(exchangeCode(p, async () => ({ ok: true, json: async () => { throw new Error("bad json"); } })), /token exchange failed/);
});
