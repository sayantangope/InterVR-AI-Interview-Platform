import { createHmac } from "node:crypto";

/** Cognito's SECRET_HASH: base64(HMAC-SHA256(key = client secret, msg = username + clientId)). */
export function secretHash(username: string, clientId: string, clientSecret: string): string {
  return createHmac("sha256", clientSecret).update(username + clientId).digest("base64");
}

/** Tokens Cognito hands back after sign-in or refresh. A refresh does not return a new refresh token. */
export interface AuthTokens {
  accessToken: string;
  idToken: string;
  refreshToken?: string;
}

/**
 * The slice of Cognito the app uses, so flows can be tested with a fake.
 * `username` is always what the person typed (their email) except for refresh,
 * which needs the pool's own username (the `username` claim of their access token).
 */
export interface CognitoApi {
  signUp(p: { email: string; password: string; name?: string }): Promise<void>;
  confirmSignUp(p: { email: string; code: string }): Promise<void>;
  resendCode(p: { email: string }): Promise<void>;
  signIn(p: { email: string; password: string }): Promise<AuthTokens>;
  refresh(p: { username: string; refreshToken: string }): Promise<AuthTokens>;
  /** Ends this one sign-in: the refresh token (and tokens made from it) stops working. */
  revokeRefreshToken(refreshToken: string): Promise<void>;
  signOutEverywhere(accessToken: string): Promise<void>;
  forgotPassword(p: { email: string }): Promise<void>;
  confirmForgotPassword(p: { email: string; code: string; newPassword: string }): Promise<void>;
  changePassword(p: { accessToken: string; currentPassword: string; newPassword: string }): Promise<void>;
  updateName(p: { accessToken: string; name: string }): Promise<void>;
  /** The signed-in person's own email and name (their access token is the credential). */
  getUser(accessToken: string): Promise<{ email?: string; name?: string }>;
  /** Server-only (IAM): the account's email and name, for the data export. */
  adminGetUser(username: string): Promise<{ email?: string; name?: string; createdAt?: Date } | null>;
  /** Server-only (IAM): resolves when the account is already gone. */
  adminDeleteUser(username: string): Promise<void>;
}

/** Names of Cognito errors the flows turn into friendly messages. */
export type CognitoErrorName =
  | "UsernameExistsException"
  | "UserNotFoundException"
  | "NotAuthorizedException"
  | "UserNotConfirmedException"
  | "CodeMismatchException"
  | "ExpiredCodeException"
  | "InvalidPasswordException"
  | "LimitExceededException"
  | "TooManyRequestsException"
  | "TooManyFailedAttemptsException"
  | "InvalidParameterException"
  | "PasswordResetRequiredException";

export const cognitoErrorName = (err: unknown): string | undefined =>
  typeof err === "object" && err !== null && "name" in err && typeof err.name === "string" ? err.name : undefined;
