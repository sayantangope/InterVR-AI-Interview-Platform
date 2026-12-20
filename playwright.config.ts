import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Local runs read the same .env.local as the app (Cognito settings). Variables already set win.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

// The smoke test can use its own Cognito DEVELOPMENT pool: E2E_COGNITO_* override the app's COGNITO_* here,
// so the e2e server and the global setup both read the standard names.
const e2e = (name: string, fallback: string) => {
  const value = process.env[name];
  if (value) process.env[fallback] = value;
};
e2e("E2E_COGNITO_USER_POOL_ID", "COGNITO_USER_POOL_ID");
e2e("E2E_COGNITO_CLIENT_ID", "COGNITO_CLIENT_ID");
e2e("E2E_COGNITO_CLIENT_SECRET", "COGNITO_CLIENT_SECRET");

const PORT = process.env.E2E_PORT ?? "3100";
const baseURL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global.setup.ts",
  fullyParallel: false, // one Cognito test user, one database
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    permissions: ["camera", "microphone"],
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          // A fake camera and microphone, and no permission prompt.
          args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
        },
      },
    },
  ],
  webServer: {
    command: "node scripts/e2e-server.mjs",
    // /api/health answers 200 only once MongoDB is reachable.
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: "pipe",
    stderr: "pipe",
  },
});
