// Starts the app for the Playwright smoke test (`pnpm e2e`):
//   - an in-memory MongoDB, so the run never touches a real database and every
//     run starts empty (the same Clerk test user always lands on onboarding);
//   - `next dev` on port 3100 with every AI and voice call mocked (AI_MOCKS),
//     uploads in a temp folder, jobs inline, email printed, no limits, no Sentry/PostHog.
// Clerk keys come from the environment (E2E_CLERK_* mapped by playwright.config.ts).
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";

const PORT = process.env.E2E_PORT ?? "3100";

const mongo = await MongoMemoryServer.create();
const uploadDir = await mkdtemp(path.join(os.tmpdir(), "intervr-e2e-uploads-"));

const env = {
  ...process.env,
  // Forced, never taken from .env.local: the test must not reach real services.
  MONGODB_URI: mongo.getUri(),
  MONGODB_DB: "intervr_e2e",
  AI_MOCKS: "true",
  STORAGE_DRIVER: "local",
  LOCAL_UPLOAD_DIR: uploadDir,
  JOBS_MODE: "inline",
  EMAIL_DRIVER: "console",
  QUOTA_ENABLED: "false",
  RATE_LIMIT_ENABLED: "false",
  SENTRY_DSN: "",
  NEXT_PUBLIC_SENTRY_DSN: "",
  NEXT_PUBLIC_POSTHOG_KEY: "",
  LOG_LEVEL: "warn",
  NEXT_PUBLIC_APP_URL: `http://127.0.0.1:${PORT}`,
  // Clerk routes (same values as .env.example), so CI needs no .env file.
  NEXT_PUBLIC_CLERK_SIGN_IN_URL: process.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL || "/login",
  NEXT_PUBLIC_CLERK_SIGN_UP_URL: process.env.NEXT_PUBLIC_CLERK_SIGN_UP_URL || "/signup",
  NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL: process.env.NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL || "/dashboard",
  NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL: process.env.NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL || "/onboarding",
  NEXT_DIST_DIR: ".next-e2e",
  NEXT_TELEMETRY_DISABLED: "1",
};

const next = spawn("pnpm", ["exec", "next", "dev", "-p", PORT], { env, stdio: "inherit" });

let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  next.kill("SIGTERM");
  await mongo.stop().catch(() => {});
  await rm(uploadDir, { recursive: true, force: true }).catch(() => {});
  process.exit(code);
}
process.on("SIGINT", () => void stop(0));
process.on("SIGTERM", () => void stop(0));
next.on("exit", (code) => void stop(code ?? 1));
