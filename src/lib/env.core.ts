import { z } from "zod";

/** A blank value in .env (`KEY=`) means "not set". */
const optional = () =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().min(1).optional());

const withDefault = <T extends z.ZodType>(schema: T, fallback: z.input<T>) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.default(fallback as never));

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
    // Clerk
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().trim().min(1),
    CLERK_SECRET_KEY: z.string().trim().min(1),
    CLERK_WEBHOOK_SIGNING_SECRET: optional(),
    // Storage
    STORAGE_DRIVER: withDefault(z.enum(["local", "s3"]), "local"),
    LOCAL_UPLOAD_DIR: withDefault(z.string().trim().min(1), ".local-uploads"),
    S3_BUCKET: optional(),
    AWS_REGION: withDefault(z.string().trim().min(1), "ap-south-1"),
    // Background jobs (PRD 3): inline = run in-process, sqs = publish to Amazon SQS
    JOBS_MODE: withDefault(z.enum(["inline", "sqs"]), "inline"),
    JOBS_QUEUE_URL: optional(),
    // AI providers
    LLM_PROVIDER: withDefault(z.string().trim().min(1), "gemini"),
    LLM_FALLBACK_PROVIDERS: csv,
    GOOGLE_GEMINI_API_KEY: optional(),
    GEMINI_MODEL: withDefault(z.string().trim().min(1), "gemini-3.5-flash-lite"),
    ASSEMBLYAI_API_KEY: optional(),
    UNREAL_SPEECH_API_KEY: optional(),
    // Logging
    LOG_LEVEL: withDefault(z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]), "info"),
  })
  .superRefine((env, ctx) => {
    if (env.STORAGE_DRIVER === "s3" && !env.S3_BUCKET) {
      ctx.addIssue({ code: "custom", path: ["S3_BUCKET"], message: "required when STORAGE_DRIVER=s3" });
    }
    if (env.JOBS_MODE === "sqs" && !env.JOBS_QUEUE_URL) {
      ctx.addIssue({ code: "custom", path: ["JOBS_QUEUE_URL"], message: "required when JOBS_MODE=sqs" });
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
