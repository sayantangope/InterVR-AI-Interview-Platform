import assert from "node:assert/strict";
import { test } from "node:test";
import { secretHash, type AuthTokens } from "./cognito.core";
import { clearedCookies, COOKIE, sessionCookies } from "./cookies";
import { resolveSession, unverifiedUsername, type TokenVerifier } from "./session.core";

const jwt = (payload: object) => `h.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.s`;
const tokens = (n: string): AuthTokens => ({ accessToken: jwt({ username: "u-1", n }), idToken: "id-" + n });

/** A fake verifier: "good*" or a token whose payload says n=new is valid for user-1; n=old is expired; the rest is invalid. */
const marker = (t: string): string | undefined => {
  try {
    return (JSON.parse(Buffer.from(t.split(".")[1] ?? "", "base64url").toString("utf8")) as { n?: string }).n;
  } catch {
    return undefined;
  }
};
const verify: TokenVerifier = async (t) =>
  t.startsWith("good") || marker(t) === "new"
    ? { status: "valid", userId: "user-1", username: "u-1" }
    : marker(t) === "old"
      ? { status: "expired" }
      : { status: "invalid" };

const never = async (): Promise<AuthTokens> => assert.fail("must not refresh");

test("secretHash matches an independently computed HMAC-SHA256", () => {
  assert.equal(secretHash("user@example.com", "client123", "client-secret-value"), "unoMOiCWqt2G0FGzUtRdt7a1x7yPvnVjTBTujbGc7AI=");
});

test("a valid access token signs the user in without touching Cognito", async () => {
  assert.deepEqual(await resolveSession({ access: "good-1" }, { verify, refresh: never }), { userId: "user-1" });
});

test("no access cookie means signed out, with nothing to clear", async () => {
  assert.deepEqual(await resolveSession({ refresh: "r" }, { verify, refresh: never }), { userId: null });
});

test("a tampered or foreign token is signed out and its cookies are cleared", async () => {
  assert.deepEqual(await resolveSession({ access: "forged", refresh: "r" }, { verify, refresh: never }), { userId: null, clear: true });
});

test("an expired access token is renewed with the refresh token, using the username from the old token", async () => {
  const old = jwt({ username: "u-1", n: "old" });
  let seen: { username: string; refreshToken: string } | undefined;
  const result = await resolveSession(
    { access: old, refresh: "refresh-1" },
    {
      verify,
      refresh: async (p) => {
        seen = p;
        return tokens("new");
      },
    },
  );
  assert.deepEqual(seen, { username: "u-1", refreshToken: "refresh-1" });
  assert.equal(result.userId, "user-1");
  assert.equal(result.renewed?.idToken, "id-new");
});

test("expired with no refresh token, or a refresh Cognito refuses, signs out and clears", async () => {
  const old = jwt({ username: "u-1", n: "old" });
  assert.deepEqual(await resolveSession({ access: old }, { verify, refresh: never }), { userId: null, clear: true });
  const refused = await resolveSession({ access: old, refresh: "revoked" }, { verify, refresh: async () => Promise.reject(new Error("NotAuthorizedException")) });
  assert.deepEqual(refused, { userId: null, clear: true });
});

test("a refresh that returns a token we cannot verify is not trusted", async () => {
  const old = jwt({ username: "u-1", n: "old" });
  const result = await resolveSession({ access: old, refresh: "r" }, { verify, refresh: async () => ({ accessToken: "garbage", idToken: "x" }) });
  assert.deepEqual(result, { userId: null, clear: true });
});

test("unverifiedUsername reads the claim and shrugs off junk", () => {
  assert.equal(unverifiedUsername(jwt({ username: "abc" })), "abc");
  assert.equal(unverifiedUsername("not-a-jwt"), null);
  assert.equal(unverifiedUsername(jwt({ sub: "x" })), null);
});

test("session cookies are httpOnly, SameSite=Lax, path /, and honour the secure flag", () => {
  const set = sessionCookies({ accessToken: "a", idToken: "i", refreshToken: "r" }, true);
  assert.deepEqual(set.map((c) => c.name), [COOKIE.access, COOKIE.id, COOKIE.refresh]);
  for (const c of set) assert.deepEqual({ ...c.options, maxAge: 0 }, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
  assert.equal(set[0].options.maxAge, 86400);
  assert.equal(set[2].options.maxAge, 30 * 86400);
  assert.equal(sessionCookies({ accessToken: "a", idToken: "i" }, false).length, 2); // a refresh keeps the old refresh cookie
});

test("clearing expires all three cookies", () => {
  const cleared = clearedCookies(true);
  assert.equal(cleared.length, 3);
  for (const c of cleared) assert.deepEqual([c.value, c.options.maxAge], ["", 0]);
});
