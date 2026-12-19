import { GetSecretValueCommand, SecretsManagerClient } from "@aws-sdk/client-secrets-manager";

/** Secrets the Lambdas may copy into process.env. Anything else in the secret is ignored. */
export const ALLOWED_SECRET_KEYS = [
  "MONGODB_URI",
  "MONGODB_DB",
  "GOOGLE_GEMINI_API_KEY",
  "GEMINI_MODEL",
  "LLM_FALLBACK_PROVIDERS",
] as const;

type SecretReader = { send(command: GetSecretValueCommand): Promise<{ SecretString?: string }> };

/**
 * Cold-start step: reads the JSON secret named by APP_SECRET_ARN from AWS
 * Secrets Manager and exposes an allow-list of its keys as environment
 * variables, so src/lib/env.ts validates them like any other configuration.
 * Values already in the environment are never overwritten.
 */
export async function loadSecrets(
  env: Record<string, string | undefined> = process.env,
  client: SecretReader = new SecretsManagerClient({}),
): Promise<void> {
  const arn = env.APP_SECRET_ARN;
  if (!arn) return; // local runs and tests: configuration comes from the environment
  const res = await client.send(new GetSecretValueCommand({ SecretId: arn }));
  const values = JSON.parse(res.SecretString ?? "{}") as Record<string, unknown>;
  for (const key of ALLOWED_SECRET_KEYS) {
    const value = values[key];
    if (typeof value === "string" && value.trim() !== "" && env[key] === undefined) env[key] = value;
  }
}

let ready: Promise<void> | undefined;

/** Loads the secrets once per Lambda container. A failed load is retried on the next invocation. */
export function ensureSecrets(): Promise<void> {
  ready ??= loadSecrets().catch((error) => {
    ready = undefined;
    throw error;
  });
  return ready;
}
