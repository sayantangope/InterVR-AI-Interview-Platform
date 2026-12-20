import "server-only";
import { CognitoJwtVerifier } from "aws-jwt-verify";
import { JwtExpiredError } from "aws-jwt-verify/error";
import { getEnv } from "@/lib/env";
import type { TokenVerifier } from "./session.core";

let verifier: TokenVerifier | undefined;

/** Verifies Cognito access tokens (signature, issuer, client id, token_use, expiry). Keys are fetched once and cached. */
export function getTokenVerifier(): TokenVerifier {
  if (verifier) return verifier;
  const env = getEnv();
  if (!env.COGNITO_USER_POOL_ID || !env.COGNITO_CLIENT_ID) return (verifier = async () => ({ status: "invalid" }));
  const jwt = CognitoJwtVerifier.create({
    userPoolId: env.COGNITO_USER_POOL_ID,
    clientId: env.COGNITO_CLIENT_ID,
    tokenUse: "access",
  });
  verifier = async (token) => {
    try {
      const p = await jwt.verify(token);
      return { status: "valid", userId: p.sub, username: p.username };
    } catch (err) {
      return { status: err instanceof JwtExpiredError ? "expired" : "invalid" };
    }
  };
  return verifier;
}
