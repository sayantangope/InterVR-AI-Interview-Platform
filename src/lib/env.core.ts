import { z } from "zod";

/** A blank value in .env (`KEY=`) means "not set". */
const optional = () =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().min(1).optional());

const withDefault = <T extends z.ZodType>(schema: T, fallback: z.input<T>) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.default(fallback as never));

/** "true"/"1" and "false"/"0" (any case); blank means the default. Anything else is invalid. */
const flag = (fallback: boolean) =>
  z.preprocess((v) => {
    if (typeof v !== "string" || v.trim() === "") return undefined;
    const t = v.trim().toLowerCase();
    return t === "true" || t === "1" ? true : t === "false" || t === "0" ? false : v;
  }, z.boolean().default(fallback));

/** "a, b,,c" -> ["a", "b", "c"]. */
const csv = z.preprocess(
  (v) =>
    typeof v === "string"
      ? v
          .split(",")
          .map((n) => n.trim())
          .filter(Boolean)
      : v,
  z.array(z.string()).default([]),
);

/**
 * Every variable the server reads (PRD 9). Only variables the app needs to
 * start are required; provider keys stay optional because routes answer a
 * clear 503 when their provider is not configured.
 */
export const envSchema = z
  .object({
    // Database
    MONGODB_URI: z.string().trim().min(1),
    MONGODB_DB: optional(),
    MONGODB_MAX_POOL_SIZE: withDefault(z.coerce.number().int().min(1).max(100), 10),
    /** "web" = the Next.js app; "worker" = an AWS Lambda running src/jobs (no sign-in, no browser keys). */
    APP_RUNTIME: withDefault(z.enum(["web", "worker"]), "web"),
    // Amazon Cognito (sign-in; web only, checked below). The client secret is read with
    // `aws cognito-idp describe-user-pool-client`; the region comes from AWS_REGION.
    COGNITO_USER_POOL_ID: optional(),
    COGNITO_CLIENT_ID: optional(),
    COGNITO_CLIENT_SECRET: optional(),
    // Host of the pool's Cognito domain (stack output CognitoDomain). Set it to turn "Continue with Google" on.
    COGNITO_DOMAIN: optional(),
    // Storage
    STORAGE_DRIVER: withDefault(z.enum(["local", "s3"]), "local"),
    LOCAL_UPLOAD_DIR: withDefault(z.string().trim().min(1), ".local-uploads"),
    S3_BUCKET: optional(),
    AWS_REGION: withDefault(z.string().trim().min(1), "ap-south-1"),
    // For hosts that reserve the AWS_* names (Vercel): an access key and region under other names.
    APP_AWS_REGION: optional(),
    APP_AWS_ACCESS_KEY_ID: optional(),
    APP_AWS_SECRET_ACCESS_KEY: optional(),
    // Background jobs (PRD 3): inline = run in-process, sqs = publish to Amazon SQS
    JOBS_MODE: withDefault(z.enum(["inline", "sqs"]), "inline"),
    JOBS_QUEUE_URL: optional(),
    // Email (PRD 3): console = print to the terminal, ses = Amazon SES
    EMAIL_DRIVER: withDefault(z.enum(["console", "ses"]), "console"),
    SES_FROM_EMAIL: optional(),
    NEXT_PUBLIC_APP_URL: optional(),
    // AI providers
    LLM_PROVIDER: withDefault(z.string().trim().min(1), "gemini"),
    LLM_FALLBACK_PROVIDERS: csv,
    GOOGLE_GEMINI_API_KEY: optional(),
    GEMINI_MODEL: withDefault(z.string().trim().min(1), "gemini-3.5-flash-lite"),
    ASSEMBLYAI_API_KEY: optional(),
    UNREAL_SPEECH_API_KEY: optional(),
    // Rate limits (Upstash) and quotas (PRD 6)
    RATE_LIMIT_ENABLED: flag(false),
    UPSTASH_REDIS_REST_URL: optional(),
    UPSTASH_REDIS_REST_TOKEN: optional(),
    /** The monthly interview quota is a business rule: on unless switched off (local dev). */
    QUOTA_ENABLED: flag(true),
    // Error tracking (Sentry). Errors are only sent when a DSN is set; a DSN is not a secret.
    SENTRY_DSN: optional(),
    SENTRY_ENVIRONMENT: optional(),
    // End-to-end tests only: answer every AI call with canned replies (never allowed in production).
    AI_MOCKS: flag(false),
    NODE_ENV: optional(),
    // Logging
    LOG_LEVEL: withDefault(z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]), "info"),
  })
  .superRefine((env, ctx) => {
    if (env.STORAGE_DRIVER === "s3" && !env.S3_BUCKET) {
      ctx.addIssue({ code: "custom", path: ["S3_BUCKET"], message: "required when STORAGE_DRIVER=s3" });
    }
    if (env.APP_RUNTIME === "web") {
      for (const name of ["COGNITO_USER_POOL_ID", "COGNITO_CLIENT_ID", "COGNITO_CLIENT_SECRET"] as const) {
        if (!env[name]) ctx.addIssue({ code: "custom", path: [name], message: "required for the web app" });
      }
    }
    if (Boolean(env.APP_AWS_ACCESS_KEY_ID) !== Boolean(env.APP_AWS_SECRET_ACCESS_KEY)) {
      ctx.addIssue({ code: "custom", path: ["APP_AWS_SECRET_ACCESS_KEY"], message: "set APP_AWS_ACCESS_KEY_ID and APP_AWS_SECRET_ACCESS_KEY together" });
    }
    if (env.EMAIL_DRIVER === "ses" && !env.SES_FROM_EMAIL) {
      ctx.addIssue({ code: "custom", path: ["SES_FROM_EMAIL"], message: "required when EMAIL_DRIVER=ses" });
    }
    if (env.JOBS_MODE === "sqs" && !env.JOBS_QUEUE_URL) {
      ctx.addIssue({ code: "custom", path: ["JOBS_QUEUE_URL"], message: "required when JOBS_MODE=sqs" });
    }
    if (env.AI_MOCKS && env.NODE_ENV === "production") {
      ctx.addIssue({ code: "custom", path: ["AI_MOCKS"], message: "must not be enabled in production" });
    }
    if (env.RATE_LIMIT_ENABLED) {
      for (const name of ["UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"] as const) {
        if (!env[name]) ctx.addIssue({ code: "custom", path: [name], message: "required when RATE_LIMIT_ENABLED=true" });
      }
    }
  });

export type Env = z.output<typeof envSchema>;

/** Thrown for a bad configuration. Lists variable NAMES only, never values (they can be secrets). */
export class EnvError extends Error {
  constructor(public readonly variables: string[]) {
    super(`Invalid environment configuration: ${variables.join(", ")}`);
    this.name = "EnvError";
  }
}

/** Validates `source` (normally process.env). Pure, so it can be unit tested. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;
  const names = new Set<string>();
  for (const issue of result.error.issues) {
    const name = String(issue.path[0] ?? "env");
    const raw = source[name];
    names.add(`${name} (${raw === undefined || raw.trim() === "" ? "missing" : "invalid"})`);
  }
  throw new EnvError([...names]);
}
