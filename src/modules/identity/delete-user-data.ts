import { assertUserId } from "@/lib/ids";
import { deleteUserData as deleteConsentData } from "../consent/service";
import { deleteUserData as deleteIntegrityData } from "../integrity/service";
import { deleteUserData as deleteSessionData } from "../interview-session/service";
import { deleteUserData as deleteProfileData } from "../profile-resume/service";
import { deleteUserData as deleteReportData } from "../reporting/service";
import { deleteAccountOwnedData } from "./repo";

/**
 * Deletes every document a user owns (Clerk user.deleted webhook, PRD 5) by
 * asking each module to remove its own data. Idempotent: running it again for
 * the same user is a no-op. Stored files (S3 / local uploads) are cleaned up
 * separately.
 */
export async function deleteAllUserData(userId: string): Promise<void> {
  const id = assertUserId(userId);
  await Promise.all([
    deleteProfileData(id),
    deleteSessionData(id),
    deleteReportData(id),
    deleteIntegrityData(id),
    deleteConsentData(id),
    deleteAccountOwnedData(id),
  ]);
}
