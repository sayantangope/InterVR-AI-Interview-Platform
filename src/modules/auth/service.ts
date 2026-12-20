import "server-only";
import { getCognito } from "@/lib/auth/cognito";
import { cognitoErrorName, type AuthTokens } from "@/lib/auth/cognito.core";
import {
  authorizeUrl,
  callbackUrl,
  decodeOAuthState,
  encodeOAuthState,
  exchangeCode,
  newPkce,
  newState,
  sameState,
} from "@/lib/auth/oauth.core";
import { publicOrigin } from "@/lib/auth/request";
import { getTokenVerifier } from "@/lib/auth/tokens";
import { getEnv } from "@/lib/env";
import { AppError, badRequest, rateLimited } from "@/lib/errors";
import type { z } from "zod";
import type { confirmSchema, emailOnlySchema, loginSchema, resetSchema, signUpSchema } from "./schemas";

const PASSWORD_RULE = "Use at least 8 characters with a lowercase letter, an uppercase letter and a number.";

/**
 * Turns a Cognito failure into something safe to show. Anything not listed is
 * rethrown untouched, so it is logged (type only) and answered as a plain 500.
 */
function friendly(err: unknown, over: Partial<Record<string, AppError>> = {}): never {
  const name = cognitoErrorName(err);
  const known: Record<string, AppError> = {
    InvalidPasswordException: new AppError(422, "weak_password", PASSWORD_RULE),
    CodeMismatchException: badRequest("That code is not right. Check it and try again.", "bad_code"),
    ExpiredCodeException: badRequest("That code has expired. Request a new one.", "expired_code"),
    LimitExceededException: rateLimited("Too many attempts. Please wait a while and try again."),
    TooManyRequestsException: rateLimited("Too many attempts. Please wait a minute and try again."),
    TooManyFailedAttemptsException: rateLimited("Too many attempts. Please wait a while and try again."),
    ...over,
  };
  if (name && known[name]) throw known[name];
  throw err;
}

export async function signUp(input: z.infer<typeof signUpSchema>): Promise<void> {
  try {
    await getCognito().signUp(input);
  } catch (err) {
    friendly(err, {
      UsernameExistsException: new AppError(409, "email_taken", "An account with this email already exists. Sign in instead."),
      InvalidParameterException: badRequest("Please check your email and password and try again."),
    });
  }
}

export async function confirmSignUp(input: z.infer<typeof confirmSchema>): Promise<void> {
  try {
    await getCognito().confirmSignUp(input);
  } catch (err) {
    // Wrong address or already confirmed: same answer as a wrong code, so nothing is revealed.
    friendly(err, {
      UserNotFoundException: badRequest("That code is not right. Check it and try again.", "bad_code"),
      NotAuthorizedException: badRequest("That code is not right. Check it and try again.", "bad_code"),
    });
  }
}

/** Always answers the same, whether or not the address has an unconfirmed account. */
export async function resendCode(input: z.infer<typeof emailOnlySchema>): Promise<void> {
  try {
    await getCognito().resendCode(input);
  } catch (err) {
    const name = cognitoErrorName(err);
    if (name === "UserNotFoundException" || name === "InvalidParameterException" || name === "NotAuthorizedException") return;
    friendly(err);
  }
}

/** Tokens for a correct email and password. A wrong password and an unknown email look the same. */
export async function login(input: z.infer<typeof loginSchema>): Promise<AuthTokens> {
  try {
    return await getCognito().signIn(input);
  } catch (err) {
    const wrong = new AppError(401, "invalid_credentials", "Incorrect email or password.");
    friendly(err, {
      NotAuthorizedException: wrong,
      UserNotFoundException: wrong,
      PasswordResetRequiredException: wrong,
      UserNotConfirmedException: new AppError(403, "email_not_verified", "Please verify your email first. We can send you a new code."),
    });
  }
}

/** Always answers the same, so the form cannot be used to find out who has an account. */
export async function forgotPassword(input: z.infer<typeof emailOnlySchema>): Promise<void> {
  try {
    await getCognito().forgotPassword(input);
  } catch (err) {
    const name = cognitoErrorName(err);
    if (name === "UserNotFoundException" || name === "InvalidParameterException" || name === "NotAuthorizedException") return;
    friendly(err);
  }
}

export async function resetPassword(input: z.infer<typeof resetSchema>): Promise<void> {
  try {
    await getCognito().confirmForgotPassword(input);
  } catch (err) {
    friendly(err, {
      UserNotFoundException: badRequest("That code is not right. Check it and try again.", "bad_code"),
      NotAuthorizedException: badRequest("That code is not right. Check it and try again.", "bad_code"),
    });
  }
}

/** Ends this sign-in. Never fails the sign-out itself: the cookies are cleared either way. */
export async function logout(refreshToken: string | undefined): Promise<void> {
  if (!refreshToken) return;
  try {
    await getCognito().revokeRefreshToken(refreshToken);
  } catch {
    // already revoked or Cognito unreachable: the browser is signed out regardless
  }
}

/** True when "Continue with Google" is set up (the Cognito domain is configured). */
export const googleEnabled = (): boolean => Boolean(getEnv().COGNITO_DOMAIN);

/**
 * Step 1 of Google sign-in: where to send the browser, and the value for the short-lived
 * state cookie (random state + PKCE verifier + where to land afterwards).
 */
export function googleStart(headers: Headers, next: string): { url: string; stateCookie: string } {
  const env = getEnv();
  if (!env.COGNITO_DOMAIN || !env.COGNITO_CLIENT_ID) throw new AppError(503, "google_unavailable", "Google sign-in is not available.");
  const { verifier, challenge } = newPkce();
  const state = newState();
  return {
    url: authorizeUrl({
      domain: env.COGNITO_DOMAIN,
      clientId: env.COGNITO_CLIENT_ID,
      redirectUri: callbackUrl(publicOrigin(headers)),
      state,
      challenge,
    }),
    stateCookie: encodeOAuthState({ state, verifier, next }),
  };
}

/**
 * Step 2: Google sent the person back with a one-time code. The state must match the one in
 * their cookie (so only the browser that started it can finish), the code is traded for tokens
 * with the PKCE verifier, and the access token is verified before it becomes a session.
 */
export async function googleFinish(
  headers: Headers,
  params: { code: string | null; state: string | null },
  stateCookie: string | undefined,
): Promise<{ tokens: AuthTokens; next: string }> {
  const env = getEnv();
  const saved = decodeOAuthState(stateCookie);
  if (!env.COGNITO_DOMAIN || !env.COGNITO_CLIENT_ID || !env.COGNITO_CLIENT_SECRET) {
    throw new AppError(503, "google_unavailable", "Google sign-in is not available.");
  }
  if (!saved || !params.code || !params.state || !sameState(saved.state, params.state)) {
    throw badRequest("The sign-in could not be completed. Please try again.", "bad_state");
  }
  const tokens = await exchangeCode({
    domain: env.COGNITO_DOMAIN,
    clientId: env.COGNITO_CLIENT_ID,
    clientSecret: env.COGNITO_CLIENT_SECRET,
    redirectUri: callbackUrl(publicOrigin(headers)),
    code: params.code,
    verifier: saved.verifier,
  });
  if ((await getTokenVerifier()(tokens.accessToken)).status !== "valid") throw badRequest("The sign-in could not be completed. Please try again.", "bad_token");
  return { tokens, next: saved.next };
}
