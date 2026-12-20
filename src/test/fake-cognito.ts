import { type AuthTokens, type CognitoApi } from "@/lib/auth/cognito.core";

/** A tiny in-memory Cognito for tests: accounts, codes, tokens, and calls to assert on. */
export function makeFakeCognito() {
  const users = new Map<string, { password: string; confirmed: boolean; name?: string; sub: string }>();
  const calls: string[] = [];
  let n = 0;
  let failWith: string | null = null;
  const methodFailures = new Map<string, string>();
  const maybeFail = (method: string) => {
    const name = methodFailures.get(method);
    if (name) throw fail(name);
  };
  const userFor = (accessToken: string) => {
    const sub = (JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8")) as { sub?: string }).sub;
    return [...users.values()].find((v) => v.sub === sub);
  };
  const admin = { deleted: [] as string[], renamed: [] as { accessToken: string; name: string }[] };
  const fail = (name: string) => Object.assign(new Error(name), { name });
  const jwt = (p: object) => `h.${Buffer.from(JSON.stringify(p)).toString("base64url")}.s`;

  const api: CognitoApi = {
    async signUp({ email, password, name }) {
      calls.push("signUp");
      if (failWith) throw fail(failWith);
      if (users.has(email)) throw fail("UsernameExistsException");
      if (password.length < 8 || !/[A-Z]/.test(password) || !/\d/.test(password)) throw fail("InvalidPasswordException");
      users.set(email, { password, confirmed: false, name, sub: `sub-${++n}` });
    },
    async confirmSignUp({ email, code }) {
      calls.push("confirmSignUp");
      const u = users.get(email);
      if (!u) throw fail("UserNotFoundException");
      if (code !== "123456") throw fail("CodeMismatchException");
      u.confirmed = true;
    },
    async resendCode({ email }) {
      calls.push("resendCode");
      if (!users.has(email)) throw fail("UserNotFoundException");
    },
    async signIn({ email, password }) {
      calls.push("signIn");
      if (failWith) throw fail(failWith);
      const u = users.get(email);
      if (!u || u.password !== password) throw fail("NotAuthorizedException");
      if (!u.confirmed) throw fail("UserNotConfirmedException");
      return issue(u.sub, email);
    },
    async refresh({ username, refreshToken }) {
      calls.push("refresh");
      const u = [...users.entries()].find(([, v]) => v.sub === username);
      if (!u || refreshToken !== "refresh-" + username) throw fail("NotAuthorizedException");
      return { ...issue(u[1].sub, u[0]), refreshToken: undefined };
    },
    async revokeRefreshToken() {
      calls.push("revoke");
    },
    async signOutEverywhere() {
      calls.push("signOutEverywhere");
    },
    async forgotPassword({ email }) {
      calls.push("forgotPassword");
      if (!users.has(email)) throw fail("UserNotFoundException");
    },
    async confirmForgotPassword({ email, code, newPassword }) {
      calls.push("confirmForgotPassword");
      const u = users.get(email);
      if (!u) throw fail("UserNotFoundException");
      if (code !== "123456") throw fail("CodeMismatchException");
      u.password = newPassword;
    },
    async changePassword({ accessToken, currentPassword, newPassword }) {
      calls.push("changePassword");
      maybeFail("changePassword");
      const u = userFor(accessToken);
      if (!u || u.password !== currentPassword) throw fail("NotAuthorizedException");
      if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/\d/.test(newPassword)) throw fail("InvalidPasswordException");
      u.password = newPassword;
    },
    async updateName({ accessToken, name }) {
      calls.push("updateName");
      maybeFail("updateName");
      const u = userFor(accessToken);
      if (!u) throw fail("NotAuthorizedException");
      u.name = name;
      admin.renamed.push({ accessToken, name });
    },
    async getUser(accessToken) {
      calls.push("getUser");
      const sub = (JSON.parse(Buffer.from(accessToken.split(".")[1] ?? "", "base64url").toString("utf8")) as { sub?: string }).sub;
      const e = [...users.entries()].find(([, v]) => v.sub === sub);
      if (!e) throw fail("NotAuthorizedException");
      return { email: e[0], name: e[1].name };
    },
    async adminGetUser(username) {
      calls.push("adminGetUser");
      maybeFail("adminGetUser");
      const e = [...users.entries()].find(([, v]) => v.sub === username);
      return e ? { email: e[0], name: e[1].name } : null;
    },
    async adminDeleteUser(username) {
      calls.push("adminDeleteUser");
      maybeFail("adminDeleteUser");
      admin.deleted.push(username);
      for (const [email, u] of users) if (u.sub === username) users.delete(email);
    },
  };

  function issue(sub: string, email: string): AuthTokens {
    return {
      accessToken: jwt({ sub, username: sub, token_use: "access" }),
      idToken: jwt({ sub, email, token_use: "id" }),
      refreshToken: "refresh-" + sub,
    };
  }

  return {
    api,
    calls,
    users,
    /** Sub ids passed to adminDeleteUser, and names set through updateName. */
    admin,
    /** Make every call of one method (e.g. "adminDeleteUser") throw this Cognito error name; null clears it. */
    failMethod(method: string, name: string | null) {
      if (name) methodFailures.set(method, name);
      else methodFailures.delete(method);
    },
    /** Make the next signUp/signIn throw this Cognito error name (null to stop). */
    failWith(name: string | null) {
      failWith = name;
    },
    /** Skip the email step: an account that can sign in. */
    addConfirmedUser(email: string, password: string) {
      const sub = `sub-${++n}`;
      users.set(email, { password, confirmed: true, sub });
      return sub;
    },
  };
}
