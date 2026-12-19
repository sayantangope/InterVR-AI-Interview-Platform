import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { InvalidIdError } from "@/lib/ids";
import { AiTimeoutError, AiUnavailableError, ModelOutputError } from "@/lib/model-output";

/**
 * An error whose message is safe to show the user. Services throw these;
 * anything else is treated as a bug and answered with a generic 500.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly retryable = false,
    /** Sent as the `Retry-After` header (seconds) when set. */
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const badRequest = (message = "Invalid request.", code = "bad_request") => new AppError(400, code, message);
export const unauthenticated = (message = "Please sign in to continue.") =>
  new AppError(401, "unauthenticated", message);
export const forbidden = (message = "You do not have access to this resource.") =>
  new AppError(403, "forbidden", message);
export const notFound = (message = "Not found.") => new AppError(404, "not_found", message);
export const conflict = (message: string) => new AppError(409, "conflict", message);
export const payloadTooLarge = (message: string) => new AppError(413, "too_large", message);
export const unsupportedType = (message: string) => new AppError(415, "unsupported_type", message);
export const rateLimited = (message = "Too many requests. Please slow down and retry.", retryAfterSeconds?: number) =>
  new AppError(429, "rate_limited", message, true, retryAfterSeconds);
export const unavailable = (message: string, code = "unavailable") => new AppError(503, code, message, true);

export interface ErrorInfo {
  status: number;
  code: string;
  /** Always safe to show to the user. */
  message: string;
  retryable: boolean;
  /** False for bugs and unknown failures: the caller should log them. */
  expected: boolean;
  retryAfterSeconds?: number;
}

/**
 * Maps anything thrown to a safe description (P27): database and provider
 * messages are never passed through, because they can contain personal data.
 */
export function describeError(err: unknown): ErrorInfo {
  if (err instanceof AppError) {
    return {
      status: err.status,
      code: err.code,
      message: err.message,
      retryable: err.retryable,
      expected: true,
      retryAfterSeconds: err.retryAfterSeconds,
    };
  }
  if (err instanceof ZodError || err instanceof InvalidIdError) {
    return { status: 400, code: "bad_request", message: "Invalid request.", retryable: false, expected: true };
  }
  if (err instanceof ModelOutputError) {
    return {
      status: 502,
      code: "bad_model_output",
      message: "The AI service returned an unusable response. Please retry.",
      retryable: true,
      expected: true,
    };
  }
  if (err instanceof AiUnavailableError) {
    return {
      status: 503,
      code: "ai_unavailable",
      message: "The AI service is temporarily unavailable. Please retry in a moment.",
      retryable: true,
      expected: true,
    };
  }
  if (err instanceof AiTimeoutError) {
    return {
      status: 504,
      code: "ai_timeout",
      message: "The AI service took too long to respond. Please retry.",
      retryable: true,
      expected: true,
    };
  }
  if (providerStatus(err) === 429) {
    return {
      status: 429,
      code: "rate_limited",
      message: "The AI service is busy right now. Please retry in a moment.",
      retryable: true,
      expected: true,
    };
  }
  return {
    status: 500,
    code: "internal",
    message: "Something went wrong. Please try again.",
    retryable: false,
    expected: false,
  };
}

/** HTTP status a provider SDK attached to its error, if any. */
export function providerStatus(err: unknown): number | undefined {
  const status = (err as { statusCode?: unknown } | null)?.statusCode;
  return typeof status === "number" ? status : undefined;
}

export interface ErrorBody {
  error: { code: string; message: string; retryable: boolean };
}

/** The PRD 5 error envelope: `{ error: { code, message, retryable } }`. */
export function toErrorResponse(err: unknown): NextResponse<ErrorBody> {
  const { status, code, message, retryable, retryAfterSeconds } = describeError(err);
  const headers = retryAfterSeconds ? { "Retry-After": String(Math.max(1, Math.ceil(retryAfterSeconds))) } : undefined;
  return NextResponse.json({ error: { code, message, retryable } }, { status, headers });
}

/** The PRD 5 success envelope: `{ data }`. */
export function ok<T>(data: T, init?: ResponseInit): NextResponse<{ data: T }> {
  return NextResponse.json({ data }, init);
}
