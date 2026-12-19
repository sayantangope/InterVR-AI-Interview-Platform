import * as Sentry from "@sentry/nextjs";
import { getEnv } from "@/lib/env";
import { dataCollection } from "@/lib/sentry-options";
import { scrubBreadcrumb, scrubEvent } from "@/lib/sentry-scrub";

/** Runs once when the server starts. Sentry is off unless SENTRY_DSN is set. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return; // no edge routes in this app

  let dsn: string | undefined;
  let environment: string | undefined;
  try {
    ({ SENTRY_DSN: dsn, SENTRY_ENVIRONMENT: environment } = getEnv());
  } catch {
    return; // a broken environment is reported per request; do not stop the server from starting
  }
  if (!dsn) return;

  Sentry.init({
    dsn,
    environment: environment ?? process.env.NODE_ENV,
    dataCollection,
    tracesSampleRate: 0, // errors only: no performance traces (they carry URLs and timings)
    maxBreadcrumbs: 20,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  });
}

export const onRequestError = Sentry.captureRequestError;
