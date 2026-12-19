import * as Sentry from "@sentry/nextjs";
import { publicEnv } from "@/lib/public-env";
import { dataCollection } from "@/lib/sentry-options";
import { scrubBreadcrumb, scrubEvent } from "@/lib/sentry-scrub";

// Browser error tracking. Off unless NEXT_PUBLIC_SENTRY_DSN is set. No session
// replay, no tracing: only the error, its stack and the user's Clerk id.
Sentry.init({
  dsn: publicEnv.sentryDsn,
  enabled: Boolean(publicEnv.sentryDsn),
  environment: publicEnv.appEnvironment,
  dataCollection,
  tracesSampleRate: 0,
  maxBreadcrumbs: 20,
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
