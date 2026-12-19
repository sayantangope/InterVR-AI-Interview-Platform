import "server-only";
import * as Sentry from "@sentry/nextjs";

/**
 * Server-side error reporting. Sentry is only active when SENTRY_DSN is set
 * (src/instrumentation.ts); without it these calls do nothing. The error object
 * is sent as is (stack, type); request data is stripped by sentry-scrub.
 */
export function reportError(error: unknown): void {
  Sentry.captureException(error);
}

/** Tags the rest of this request's errors with the signed-in user's Clerk id (nothing else). */
export function identifyUser(userId: string): void {
  Sentry.setUser({ id: userId });
}
