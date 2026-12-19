import {
  Consent,
  IntegrityEvent,
  InterviewSession,
  Profile,
  Report,
  Resume,
  UsageLedger,
} from "@/models";
import { assertUserId } from "@/lib/ids";

/**
 * Deletes every document a user owns (Clerk user.deleted webhook, PRD 5).
 * Idempotent: running it again for the same user is a no-op. Stored files
 * (S3 / local uploads) are cleaned up separately.
 */
export async function deleteAllUserData(userId: string): Promise<void> {
  const id = assertUserId(userId);
  await Promise.all([
    Profile.deleteMany({ userId: id }),
    Resume.deleteMany({ userId: id }),
    InterviewSession.deleteMany({ userId: id }),
    Report.deleteMany({ userId: id }),
    IntegrityEvent.deleteMany({ userId: id }),
    UsageLedger.deleteMany({ userId: id }),
    Consent.deleteMany({ userId: id }),
  ]);
}
