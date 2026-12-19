import { UsageLedger } from "@/models";
import { assertUserId } from "@/lib/ids";

/** Removes the usage ledger a user owns (account deletion). Consents are deleted by the consent module. */
export function deleteAccountOwnedData(userId: string) {
  const id = assertUserId(userId);
  return UsageLedger.deleteMany({ userId: id });
}
