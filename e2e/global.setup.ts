import { randomUUID } from "node:crypto";
import {
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  CognitoIdentityProviderClient,
} from "@aws-sdk/client-cognito-identity-provider";

/**
 * Prepares the signed-in smoke test: makes sure the test user exists in the
 * Cognito DEVELOPMENT pool (email already verified, no email sent) and gives it a
 * fresh random password for this run. Skipped unless a pool and a test email are
 * configured, so the public-surface tests run anywhere without AWS access.
 * Needs AWS credentials allowed to call AdminCreateUser and AdminSetUserPassword.
 */
export default async function globalSetup() {
  const pool = process.env.COGNITO_USER_POOL_ID;
  const email = process.env.E2E_COGNITO_USER_EMAIL;
  if (!pool || !email || !process.env.COGNITO_CLIENT_ID || !process.env.COGNITO_CLIENT_SECRET) return;

  const client = new CognitoIdentityProviderClient({ region: process.env.AWS_REGION || pool.split("_")[0] });
  try {
    await client.send(
      new AdminCreateUserCommand({
        UserPoolId: pool,
        Username: email,
        MessageAction: "SUPPRESS",
        UserAttributes: [
          { Name: "email", Value: email },
          { Name: "email_verified", Value: "true" },
          { Name: "name", Value: "E2E Tester" },
        ],
      }),
    );
  } catch (err) {
    if ((err as { name?: string }).name !== "UsernameExistsException") throw err; // already there from an earlier run
  }

  const password = `E2e-${randomUUID()}-aA1`; // meets the pool's rule; never reused or stored
  await client.send(new AdminSetUserPasswordCommand({ UserPoolId: pool, Username: email, Password: password, Permanent: true }));
  process.env.E2E_COGNITO_PASSWORD = password; // workers started after this inherit it
}
