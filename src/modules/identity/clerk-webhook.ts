import { NextResponse } from "next/server";
import { log } from "@/lib/logger";
import { upsertProfileFromWebhook } from "../profile-resume/service";
import { deleteAllUserData } from "./delete-user-data";

interface ClerkEvent {
  type: string;
  data: unknown;
}

/**
 * Verified Clerk webhook handling (PRD 5). Every branch is idempotent so
 * Clerk's retries and replays are harmless. `verify` is injected so the
 * handler can be tested without Clerk (the route passes verifyWebhook).
 */
export async function handleClerkWebhook<R>(
  req: R,
  deps: {
    verify: (req: R) => Promise<ClerkEvent>;
    connect: () => Promise<unknown>;
    /** Deletes the user's stored files (resumes) after their documents are gone. */
    removeFiles?: (userId: string) => Promise<void>;
  },
): Promise<NextResponse> {
  let evt: ClerkEvent;
  try {
    evt = await deps.verify(req);
  } catch {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
  }

  try {
    await deps.connect();
    const data = evt.data as { id?: string } & Parameters<typeof upsertProfileFromWebhook>[1];
    switch (evt.type) {
      case "user.created":
      case "user.updated":
        if (data.id) await upsertProfileFromWebhook(data.id, data);
        break;
      case "user.deleted":
        if (data.id) {
          await deleteAllUserData(data.id);
          await deps.removeFiles?.(data.id);
        }
        break;
      default:
        break; // other event types are acknowledged and ignored
    }
    return NextResponse.json({ ok: true });
  } catch {
    // 500 makes Clerk retry; never echo database details.
    log().error({ eventType: evt.type }, "clerk webhook handling failed");
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 500 });
  }
}
