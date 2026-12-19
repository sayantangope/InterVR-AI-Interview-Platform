import type { Types } from "mongoose";
import { forbidden, notFound, unauthenticated } from "@/lib/errors";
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
