import { NextResponse } from "next/server";
import type { Types } from "mongoose";
import { describeError, forbidden, notFound, unauthenticated } from "@/lib/errors";
import { toObjectId } from "@/lib/ids";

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
    if (!userId) throw unauthenticated();
    return { userId };
  }

  /** 401 not signed in, 404 bad id or missing session, 403 someone else's session. */
  async function requireSessionOwner(sessionId: unknown): Promise<{ userId: string; session: S }> {
    const { userId } = await requireUser();
    let id: Types.ObjectId;
    try {
      id = toObjectId(sessionId);
    } catch {
      throw notFound("Session not found.");
    }
    await deps.connect();
    const session = await deps.findSessionById(id);
    if (!session) throw notFound("Session not found.");
    if (session.userId !== userId) {
      throw forbidden("You do not have access to this session.");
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
 * Legacy `{ error: string, code }` body, used until the routes move to /api/v1
 * and the PRD envelope (errors.ts). Never leaks database or provider messages (P27).
 */
export function toErrorResponse(err: unknown): NextResponse {
  const info = describeError(err);
  if (!info.expected) {
    // Log only the error type: messages can contain personal data.
    const status = (err as { statusCode?: number } | null)?.statusCode;
    console.error(
      "Unhandled API error:",
      err instanceof Error ? err.name : typeof err,
      status ? `(provider status ${status})` : "",
    );
  }
  return NextResponse.json({ error: info.message, code: info.code }, { status: info.status });
}
