import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { NextRequest } from "next/server";
import { jsonRequest, noParams } from "@/test/fixtures";
import { makeFakeCognito } from "@/test/fake-cognito";
import { mockRouteEnv } from "@/test/route-mocks";

mockRouteEnv();
const fake = makeFakeCognito();

const post = async (name: string, body: unknown, headers: Record<string, string> = {}) => {
  const mod = (await import(`./${name}/route`)) as { POST: (r: NextRequest, c: typeof noParams) => Promise<Response> };
  return mod.POST(jsonRequest(`/api/v1/auth/${name}`, body, headers), noParams);
};

beforeEach(async () => {
  const { setCognitoForTests } = await import("@/lib/auth/cognito");
  fake.users.clear();
  fake.calls.length = 0;
  fake.failWith(null);
  setCognitoForTests(fake.api);
});

const GOOD = "Passw0rdOK";

test("sign up creates an unconfirmed account and asks for the emailed code", async () => {
  const res = await post("signup", { email: "Ana@Example.com ", password: GOOD, name: "Ana" });
  assert.equal(res.status, 201);
  assert.deepEqual((await res.json()).data, { next: "verify" });
  assert.ok(fake.users.has("ana@example.com")); // trimmed and lower-cased
  assert.equal(fake.users.get("ana@example.com")?.confirmed, false);
});

test("sign up: taken email is a 409, a weak password a 422 with the rule, junk a 400", async () => {
  fake.addConfirmedUser("a@example.com", GOOD);
  const taken = await post("signup", { email: "a@example.com", password: GOOD });
  assert.equal(taken.status, 409);
  assert.equal((await taken.json()).error.code, "email_taken");

  const weak = await post("signup", { email: "b@example.com", password: "alllowercase" });
  assert.equal(weak.status, 422);
  assert.match((await weak.json()).error.message, /8 characters/);

  assert.equal((await post("signup", { email: "not-an-email", password: GOOD })).status, 400);
  assert.equal((await post("signup", { email: "c@example.com", password: GOOD, admin: true })).status, 400); // strict
  assert.equal((await post("signup", { email: "d@example.com", password: "short" })).status, 400);
});

test("confirm: the right code confirms; a wrong code and an unknown email look the same", async () => {
  await post("signup", { email: "e@example.com", password: GOOD });
  const wrong = await post("confirm", { email: "e@example.com", code: "000000" });
  const unknown = await post("confirm", { email: "nobody@example.com", code: "123456" });
  assert.equal(wrong.status, 400);
  assert.equal(unknown.status, 400);
  assert.equal((await wrong.json()).error.code, (await unknown.json()).error.code);

  assert.equal((await post("confirm", { email: "e@example.com", code: "123456" })).status, 200);
  assert.equal(fake.users.get("e@example.com")?.confirmed, true);
  assert.equal((await post("confirm", { email: "e@example.com", code: "12ab56" })).status, 400); // not 6 digits
});

test("login: unconfirmed is a 403 that offers a new code", async () => {
  await post("signup", { email: "f@example.com", password: GOOD });
  const res = await post("login", { email: "f@example.com", password: GOOD });
  assert.equal(res.status, 403);
  assert.equal((await res.json()).error.code, "email_not_verified");
});

test("login: a wrong password and an unknown email get the identical 401", async () => {
  fake.addConfirmedUser("g@example.com", GOOD);
  const wrong = await post("login", { email: "g@example.com", password: "Wrong1234" });
  const unknown = await post("login", { email: "nobody@example.com", password: GOOD });
  assert.equal(wrong.status, 401);
  assert.deepEqual(await wrong.json(), await unknown.json());
});

test("login sets three httpOnly SameSite=Lax cookies and returns no token in the body", async () => {
  fake.addConfirmedUser("h@example.com", GOOD);
  const res = await post("login", { email: "h@example.com", password: GOOD });
  assert.equal(res.status, 200);
  const body = JSON.stringify(await res.json());
  assert.ok(!/refresh-|h\.ey|token/i.test(body), "no token in the body");

  const cookies = res.headers.getSetCookie();
  assert.deepEqual(cookies.map((c) => c.split("=")[0]).sort(), ["iv_access", "iv_id", "iv_refresh"]);
  for (const c of cookies) {
    assert.match(c, /HttpOnly/i);
    assert.match(c, /SameSite=lax/i);
    assert.match(c, /Path=\//);
  }
});

test("forgot password answers the same for known and unknown addresses; reset needs the right code", async () => {
  fake.addConfirmedUser("i@example.com", GOOD);
  const known = await post("forgot", { email: "i@example.com" });
  const unknown = await post("forgot", { email: "nobody@example.com" });
  assert.equal(known.status, 200);
  assert.deepEqual(await known.json(), await unknown.json());

  assert.equal((await post("reset", { email: "i@example.com", code: "000000", newPassword: "NewPassw0rd" })).status, 400);
  assert.equal((await post("reset", { email: "i@example.com", code: "123456", newPassword: "NewPassw0rd" })).status, 200);
  assert.equal((await post("login", { email: "i@example.com", password: GOOD })).status, 401);
  assert.equal((await post("login", { email: "i@example.com", password: "NewPassw0rd" })).status, 200);
});

test("resend answers 200 even for an address we have never seen", async () => {
  assert.equal((await post("resend", { email: "nobody@example.com" })).status, 200);
});

test("logout revokes the refresh token and clears all three cookies, and works when signed out", async () => {
  const res = await post("logout", {}, { cookie: "iv_refresh=refresh-sub-1; iv_access=a" });
  assert.equal(res.status, 200);
  assert.ok(fake.calls.includes("revoke"));
  const cleared = res.headers.getSetCookie();
  assert.equal(cleared.length, 3);
  for (const c of cleared) assert.match(c, /Max-Age=0/i);

  fake.calls.length = 0;
  assert.equal((await post("logout", {})).status, 200);
  assert.ok(!fake.calls.includes("revoke"));
});

test("a request that names a different Origin is refused; the same Origin is fine", async () => {
  fake.addConfirmedUser("j@example.com", GOOD);
  const body = { email: "j@example.com", password: GOOD };
  const evil = await post("login", body, { origin: "https://evil.example", host: "localhost" });
  assert.equal(evil.status, 403);
  assert.equal(fake.calls.length, 0, "Cognito is never reached");
  assert.equal((await post("login", body, { origin: "http://localhost", host: "localhost" })).status, 200);
  assert.equal((await post("login", body, { origin: "https://app.example.com", "x-forwarded-host": "app.example.com", host: "internal" })).status, 200);
});

test("an unexpected Cognito failure is a plain 500 that leaks nothing", async () => {
  fake.failWith("InternalErrorException");
  const res = await post("login", { email: "k@example.com", password: GOOD });
  assert.equal(res.status, 500);
  assert.ok(!JSON.stringify(await res.json()).includes("InternalErrorException"));
});
