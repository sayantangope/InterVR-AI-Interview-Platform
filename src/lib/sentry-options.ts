import type { ExhaustiveDataCollection } from "@sentry/nextjs";

/**
 * What Sentry may collect, shared by the browser and the server. Sentry 11
 * collects cookies, headers, request bodies and query strings by default, so
 * every category is switched off here (answers, resumes and tokens travel in
 * exactly those places). `satisfies` makes the build fail when an SDK update
 * adds a category, so each new one is decided on purpose.
 *
 * What is left: the error, its stack with a few lines of source, and the user's
 * Clerk id, which we set ourselves. sentry-scrub.ts is the second line of defence.
 */
export const dataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 5,
} satisfies ExhaustiveDataCollection;
