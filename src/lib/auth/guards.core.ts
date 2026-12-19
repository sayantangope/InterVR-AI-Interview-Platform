import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { Types } from "mongoose";
import { InvalidIdError, toObjectId } from "@/modules/ids";
import { AiTimeoutError, AiUnavailableError, ModelOutputError } from "@/lib/model-output";

export type AuthErrorCode = "unauthenticated" | "forbidden" | "not_found";

/** Typed auth failure; `toErrorResponse` turns it into a JSON response. */
export class AuthError extends Error {
  constructor(
    public readonly status: 401 | 403 | 404,
    public readonly code: AuthErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export interface GuardDeps<S extends { userId: string }> {
  /** Clerk's auth() from @clerk/nextjs/server (injected so tests need no Clerk). */
  auth: () => Promise<{ userId: string | null }>;
  connect: () => Promise<unknown>;
  findSessionById: (id: Types.ObjectId) => Promise<S | null>;
}

export function makeGuards<S extends { userId: string }>(deps: GuardDeps<S>) {
  /** 401 unless a Clerk session exists. `userId` only ever comes from here. */
  async function requireUser(): Promise<{ userId: string }> {
    const { userId } = await deps.auth();
    if (!userId) throw new AuthError(401, "unauthenticated", "Please sign in to continue.");
    return { userId };
  }

  /** 401 not signed in, 404 bad id or missing session, 403 someone else's session. */
  async function requireSessionOwner(sessionId: unknown): Promise<{ userId: string; session: S }> {
    const { userId } = await requireUser();
    let id: Types.ObjectId;
    try {
      id = toObjectId(sessionId);
    } catch {
      throw new AuthError(404, "not_found", "Session not found.");
    }
    await deps.connect();
    const session = await deps.findSessionById(id);
    if (!session) throw new AuthError(404, "not_found", "Session not found.");
    if (session.userId !== userId) {
      throw new AuthError(403, "forbidden", "You do not have access to this session.");
    }
    return { userId, session };
  }

  return { requireUser, requireSessionOwner };
}

/** Safe 4xx JSON for validation failures a route detects itself. */
export function jsonError(status: 400 | 404 | 409 | 413 | 415, message: string, code = "bad_request") {
  return NextResponse.json({ error: message, code }, { status });
}

/**
 * Maps a thrown error to a safe JSON response (P27): never leaks database or
 * provider messages. Phase 0 shape is `{ error: string, code }` because the
 * client reads `data.error` as a string.
 */
export function toErrorResponse(err: unknown): NextResponse {
  if (err instanceof AuthError) {
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  }
  if (err instanceof ZodError || err instanceof InvalidIdError) {
    return NextResponse.json({ error: "Invalid request.", code: "bad_request" }, { status: 400 });
  }
  if (err instanceof ModelOutputError) {
    return NextResponse.json(
      { error: "The AI service returned an unusable response. Please retry.", code: "bad_model_output" },
      { status: 502 },
    );
  }
  if (err instanceof AiUnavailableError) {
    return NextResponse.json(
      { error: "The AI service is temporarily unavailable. Please retry in a moment.", code: "ai_unavailable" },
      { status: 503 },
    );
  }
  if (err instanceof AiTimeoutError) {
    return NextResponse.json(
      { error: "The AI service took too long to respond. Please retry.", code: "ai_timeout" },
      { status: 504 },
    );
  }
  // Log only the error type: messages can contain personal data.
  const status = (err as { statusCode?: number } | null)?.statusCode;
  console.error(
    "Unhandled API error:",
    err instanceof Error ? err.name : typeof err,
    status ? `(provider status ${status})` : "",
  );
  return NextResponse.json(
    { error: "Something went wrong. Please try again.", code: "internal" },
    { status: 500 },
  );
}
