import "server-only";
import type { NextRequest } from "next/server";
import { assertSameOrigin } from "@/lib/auth/request";
import { describeError, providerStatus, toErrorResponse } from "@/lib/errors";
import { reportError } from "@/lib/monitoring";
import { bindSession, log, requestIdFrom, runWithRequestContext } from "@/lib/logger";

type Params = Record<string, string>;
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

interface RouteContext<P extends Params> {
  params: P;
}

interface Options {
  /** Name of the path parameter that holds the session id, e.g. "id". Logged as sessionId. */
  sessionParam?: string;
}

/**
 * Wraps a v1 route handler: gives the request an id (also sent back in the
 * `x-request-id` header), logs one line per request, and turns anything thrown
 * into the PRD error envelope without leaking its message.
 */
export function withRoute<P extends Params = Params>(
  name: string,
  handler: (req: NextRequest, ctx: RouteContext<P>) => Promise<Response>,
  options: Options = {},
) {
  return async (req: NextRequest, ctx: { params: Promise<P> }): Promise<Response> => {
    const requestId = requestIdFrom(req.headers);
    return runWithRequestContext(requestId, async () => {
      const started = performance.now();
      let response: Response;
      try {
        if (!SAFE_METHODS.has(req.method)) assertSameOrigin(req.headers); // CSRF: cookie-authenticated writes must come from our own site
        const params = await (ctx?.params ?? Promise.resolve({} as P));
        if (options.sessionParam) bindSession(params[options.sessionParam] ?? "");
        response = await handler(req, { params });
      } catch (err) {
        const info = describeError(err);
        if (!info.expected) {
          // Type and provider status only: messages can contain personal data.
          log().error(
            { errorType: err instanceof Error ? err.name : typeof err, providerStatus: providerStatus(err) },
            "unhandled error",
          );
          reportError(err); // Sentry (no-op without a DSN); expected AppErrors are not reported
        }
        response = toErrorResponse(err);
      }
      response.headers.set("x-request-id", requestId);
      log().info(
        { route: name, method: req.method, status: response.status, durationMs: Math.round(performance.now() - started) },
        "request",
      );
      return response;
    });
  };
}

/** The JSON body, or null if it is missing or malformed (Zod then rejects it with a 400). */
export function readJson(req: Request): Promise<unknown> {
  return req.json().catch(() => null);
}

/** The `Idempotency-Key` header if it is a sane token, otherwise null (the server makes its own). */
export function idempotencyKey(req: Request): string | null {
  const value = req.headers.get("idempotency-key")?.trim();
  return value && /^[\w.:-]{1,128}$/.test(value) ? value : null;
}
