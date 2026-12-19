import { Consent, UsageLedger } from "@/models";
import { assertUserId } from "@/lib/ids";

/** Removes the consent records and usage ledger a user owns (account deletion). */
export function deleteAccountOwnedData(userId: string) {
  const id = assertUserId(userId);
  return Promise.all([Consent.deleteMany({ userId: id }), UsageLedger.deleteMany({ userId: id })]);
}
