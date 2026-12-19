/**
 * The few settings the BROWSER bundle needs. Next.js only inlines
 * `process.env.NEXT_PUBLIC_*` when it is written out literally, so each one is
 * read here by name (this file is exempt from the "use getEnv()" lint rule,
 * which is server-only). Nothing secret may ever be added: it ships to everyone.
 */
export const publicEnv = {
  sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN || undefined,
  /** PostHog project key (public by design) and region host, e.g. https://eu.i.posthog.com. Off when the key is empty. */
  posthogKey: process.env.NEXT_PUBLIC_POSTHOG_KEY || undefined,
  posthogHost: process.env.NEXT_PUBLIC_POSTHOG_HOST || undefined,
  /** Which deployment errors came from (production, preview, ...). */
  appEnvironment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV,
};
