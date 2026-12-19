import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

/**
 * Funnel analytics go through our own /ingest path (ad blockers, and the browser
 * only ever talks to our domain). Only when a PostHog key is configured at build time.
 */
function posthogProxy(): NextConfig {
  if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return {};
  const host = (process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com").replace(/\/$/, "");
  const assetsHost = host.replace(".i.posthog.com", "-assets.i.posthog.com");
  return {
    skipTrailingSlashRedirect: true,
    async rewrites() {
      return [
        { source: "/ingest/static/:path*", destination: `${assetsHost}/static/:path*` },
        { source: "/ingest/:path*", destination: `${host}/:path*` },
      ];
    },
  };
}

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  // The end-to-end server builds into its own folder so it can run next to `pnpm dev`.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  ...posthogProxy(),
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
