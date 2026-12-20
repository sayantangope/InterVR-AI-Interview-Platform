import { cognitoErrorName, type CognitoApi } from "@/lib/auth/cognito.core";
import type { AccountUpdate } from "./schemas";

export class AccountError extends Error {
  constructor(
    public readonly status: 400 | 403 | 422 | 429,
    message: string,
  ) {
    super(message);
    this.name = "AccountError";
  }
}

/** Cognito's own wording is not for people; these are safe, specific messages. */
function friendly(err: unknown): never {
  switch (cognitoErrorName(err)) {
    case "NotAuthorizedException":
      throw new AccountError(403, "Your current password is incorrect.");
    case "InvalidPasswordException":
    case "InvalidParameterException":
      throw new AccountError(422, "Use at least 8 characters with an uppercase letter, a lowercase letter and a number.");
    case "LimitExceededException":
    case "TooManyRequestsException":
    case "TooManyFailedAttemptsException":
      throw new AccountError(429, "Too many attempts. Please wait a few minutes and try again.");
    default:
      throw err;
  }
}

/**
 * Changes the password and/or display name of the signed-in person. Cognito's
 * ChangePassword always checks the current password, and the person's own access
 * token is the credential, so no one else's account can be reached from here.
 * Password first: if it is rejected the name is left untouched.
 */
export async function updateAccount(cognito: CognitoApi, accessToken: string, input: AccountUpdate) {
  try {
    if (input.newPassword !== undefined) {
      if (!input.currentPassword) throw new AccountError(400, "Enter your current password.");
      await cognito.changePassword({ accessToken, currentPassword: input.currentPassword, newPassword: input.newPassword });
    }
    if (input.name !== undefined) await cognito.updateName({ accessToken, name: input.name });
  } catch (err) {
    if (err instanceof AccountError) throw err;
    friendly(err);
  }
  return { name: input.name ?? null, passwordChanged: input.newPassword !== undefined };
}
