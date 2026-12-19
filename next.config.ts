import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
};

// Source maps are uploaded to Sentry only when SENTRY_AUTH_TOKEN is set (CI / deploy).
// Local builds and the build in CI without secrets skip the upload entirely.
const uploadSourceMaps = Boolean(process.env.SENTRY_AUTH_TOKEN);

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  // Browser events go through our own domain so ad blockers do not drop them.
  tunnelRoute: "/monitoring",
  sourcemaps: { disable: !uploadSourceMaps },
});
