import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import pino, { type DestinationStream, type Logger } from "pino";
import { getEnv } from "./env";

/**
 * Structured JSON logs (CloudWatch-friendly). Log ids, statuses and timings,
 * never personal data: no user ids, emails, transcripts, answers, code or
 * resumes. `redact` is only a safety net for a field added by mistake.
 */
const REDACTED_KEYS = [
  "authorization",
  "cookie",
  "email",
  "transcript",
  "answer",
  "code",
  "text",
  "resume",
  "resumeText",
  "processed_resume",
  "parsed",
];

export function createLogger(opts: { level?: string; destination?: DestinationStream } = {}): Logger {
  return pino(
    {
      level: opts.level ?? "info",
      base: { service: "intervr" },
      timestamp: pino.stdTimeFunctions.isoTime,
      formatters: { level: (label) => ({ level: label }) },
      redact: { paths: [...REDACTED_KEYS, ...REDACTED_KEYS.map((k) => `*.${k}`)], censor: "[redacted]" },
    },
    opts.destination,
  );
}

let root: Logger | undefined;

function rootLogger(): Logger {
  if (root) return root;
  let level = "info";
  try {
    level = getEnv().LOG_LEVEL;
  } catch {
    // A broken configuration must not stop logging: that is when it is needed most.
  }
  return (root = createLogger({ level }));
}

interface RequestContext {
  requestId: string;
  sessionId?: string;
  logger: Logger;
}

const storage = new AsyncLocalStorage<RequestContext>();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SESSION_ID = /^[a-f\d]{24}$/i;

/** Reuses a caller's x-request-id only if it is a UUID (no log injection); otherwise makes one. */
export function requestIdFrom(headers: Headers): string {
  const incoming = headers.get("x-request-id");
  return incoming && UUID.test(incoming) ? incoming.toLowerCase() : randomUUID();
}

/** Runs `fn` with a logger that stamps every line with the request id. */
export function runWithRequestContext<T>(requestId: string, fn: () => T, base: Logger = rootLogger()): T {
  return storage.run({ requestId, logger: base.child({ requestId }) }, fn);
}

/** Adds the session id to every later log line of this request. Ignores anything that is not an id. */
export function bindSession(sessionId: string): void {
  const ctx = storage.getStore();
  if (!ctx || !SESSION_ID.test(sessionId)) return;
  ctx.sessionId = sessionId.toLowerCase();
  ctx.logger = ctx.logger.child({ sessionId: ctx.sessionId });
}

/** The logger for the current request (or the root logger outside one). */
export function log(): Logger {
  return storage.getStore()?.logger ?? rootLogger();
}

export function currentRequestId(): string | undefined {
  return storage.getStore()?.requestId;
}
