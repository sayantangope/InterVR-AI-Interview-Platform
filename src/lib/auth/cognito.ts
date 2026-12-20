import "server-only";
import {
  AdminDeleteUserCommand,
  AdminGetUserCommand,
  ChangePasswordCommand,
  CognitoIdentityProviderClient,
  ConfirmForgotPasswordCommand,
  ConfirmSignUpCommand,
  ForgotPasswordCommand,
  GetUserCommand,
  GlobalSignOutCommand,
  InitiateAuthCommand,
  ListUsersCommand,
  ResendConfirmationCodeCommand,
  RevokeTokenCommand,
  SignUpCommand,
  UpdateUserAttributesCommand,
} from "@aws-sdk/client-cognito-identity-provider";
import { awsClientConfig } from "@/lib/aws-config";
import { getEnv } from "@/lib/env";
import { unavailable } from "@/lib/errors";
import { cognitoErrorName, secretHash, type AuthTokens, type CognitoApi } from "./cognito.core";

let instance: CognitoApi | undefined;

function readConfig() {
  const env = getEnv();
  if (!env.COGNITO_USER_POOL_ID || !env.COGNITO_CLIENT_ID || !env.COGNITO_CLIENT_SECRET) {
    throw unavailable("Sign-in is not configured.", "auth_not_configured");
  }
  return {
    poolId: env.COGNITO_USER_POOL_ID,
    clientId: env.COGNITO_CLIENT_ID,
    clientSecret: env.COGNITO_CLIENT_SECRET,
    client: new CognitoIdentityProviderClient(awsClientConfig(env)),
  };
}

const tokensOf = (r: { AuthenticationResult?: { AccessToken?: string; IdToken?: string; RefreshToken?: string } }): AuthTokens => {
  const a = r.AuthenticationResult;
  if (!a?.AccessToken || !a.IdToken) throw unavailable("Sign-in did not finish. Please try again.", "auth_incomplete");
  return { accessToken: a.AccessToken, idToken: a.IdToken, refreshToken: a.RefreshToken };
};

/** Tests only: use a fake Cognito (null restores the real one). */
export function setCognitoForTests(fake: CognitoApi | null) {
  instance = fake ?? undefined;
}

/** The real Cognito, created on first use. */
export function getCognito(): CognitoApi {
  if (instance) return instance;
  const { poolId, clientId, clientSecret, client } = readConfig();
  const hash = (username: string) => secretHash(username, clientId, clientSecret);
  // An email+password account's username IS its `sub`. A Google account's is "Google_<id>", so look it up by `sub`.
  const SUB = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const usernameFor = async (sub: string): Promise<string | null> => {
    if (!SUB.test(sub)) return null; // never put anything but a UUID into the filter
    const r = await client.send(new ListUsersCommand({ UserPoolId: poolId, Filter: `sub = "${sub}"`, Limit: 1 }));
    return r.Users?.[0]?.Username ?? null;
  };

  instance = {
    async signUp({ email, password, name }) {
      await client.send(
        new SignUpCommand({
          ClientId: clientId,
          SecretHash: hash(email),
          Username: email,
          Password: password,
          UserAttributes: [{ Name: "email", Value: email }, ...(name ? [{ Name: "name", Value: name }] : [])],
        }),
      );
    },
    async confirmSignUp({ email, code }) {
      await client.send(new ConfirmSignUpCommand({ ClientId: clientId, SecretHash: hash(email), Username: email, ConfirmationCode: code }));
    },
    async resendCode({ email }) {
      await client.send(new ResendConfirmationCodeCommand({ ClientId: clientId, SecretHash: hash(email), Username: email }));
    },
    async signIn({ email, password }) {
      return tokensOf(
        await client.send(
          new InitiateAuthCommand({
            ClientId: clientId,
            AuthFlow: "USER_PASSWORD_AUTH",
            AuthParameters: { USERNAME: email, PASSWORD: password, SECRET_HASH: hash(email) },
          }),
        ),
      );
    },
    async refresh({ username, refreshToken }) {
      return tokensOf(
        await client.send(
          new InitiateAuthCommand({
            ClientId: clientId,
            AuthFlow: "REFRESH_TOKEN_AUTH",
            AuthParameters: { REFRESH_TOKEN: refreshToken, SECRET_HASH: hash(username) },
          }),
        ),
      );
    },
    async revokeRefreshToken(refreshToken) {
      await client.send(new RevokeTokenCommand({ ClientId: clientId, ClientSecret: clientSecret, Token: refreshToken }));
    },
    async signOutEverywhere(accessToken) {
      await client.send(new GlobalSignOutCommand({ AccessToken: accessToken }));
    },
    async forgotPassword({ email }) {
      await client.send(new ForgotPasswordCommand({ ClientId: clientId, SecretHash: hash(email), Username: email }));
    },
    async confirmForgotPassword({ email, code, newPassword }) {
      await client.send(
        new ConfirmForgotPasswordCommand({
          ClientId: clientId,
          SecretHash: hash(email),
          Username: email,
          ConfirmationCode: code,
          Password: newPassword,
        }),
      );
    },
    async changePassword({ accessToken, currentPassword, newPassword }) {
      await client.send(new ChangePasswordCommand({ AccessToken: accessToken, PreviousPassword: currentPassword, ProposedPassword: newPassword }));
    },
    async updateName({ accessToken, name }) {
      await client.send(new UpdateUserAttributesCommand({ AccessToken: accessToken, UserAttributes: [{ Name: "name", Value: name }] }));
    },
    async getUser(accessToken) {
      const r = await client.send(new GetUserCommand({ AccessToken: accessToken }));
      const attr = (n: string) => r.UserAttributes?.find((a) => a.Name === n)?.Value;
      return { email: attr("email"), name: attr("name") };
    },
    async adminGetUser(username) {
      try {
        const r = await client.send(new AdminGetUserCommand({ UserPoolId: poolId, Username: (await usernameFor(username)) ?? username }));
        const attr = (n: string) => r.UserAttributes?.find((a) => a.Name === n)?.Value;
        return { email: attr("email"), name: attr("name"), createdAt: r.UserCreateDate };
      } catch (err) {
        if (cognitoErrorName(err) === "UserNotFoundException") return null;
        throw err;
      }
    },
    async adminDeleteUser(username) {
      try {
        await client.send(new AdminDeleteUserCommand({ UserPoolId: poolId, Username: (await usernameFor(username)) ?? username }));
      } catch (err) {
        if (cognitoErrorName(err) === "UserNotFoundException") return; // already gone
        throw err;
      }
    },
  };
  return instance;
}
