import { AppError } from "@/lib/errors";

export interface DeleteAccountDeps {
  /** Removes every database document the user owns (idempotent). */
  deleteData: (userId: string) => Promise<void>;
  /** Removes the user's stored files, e.g. resume PDFs (idempotent). */
  removeFiles: (userId: string) => Promise<void>;
  /** Deletes the sign-in account. Must resolve when it is already gone. */
  deleteClerkUser: (userId: string) => Promise<void>;
}

/**
 * Erases an account (PRD 1.5: delete my data): documents, then files, then the
 * Clerk user LAST. Order matters: the Clerk user is the only handle the person
 * has to retry with, so it is removed only once everything else is gone, and a
 * failed step leaves a retryable 502 instead of a half-deleted account.
 * Every step is idempotent, so retrying is always safe, and the Clerk
 * `user.deleted` webhook runs the same cleanup again as a backstop.
 */
export async function deleteAccount(userId: string, deps: DeleteAccountDeps): Promise<void> {
  try {
    await deps.deleteData(userId);
    await deps.removeFiles(userId);
    await deps.deleteClerkUser(userId);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      502,
      "account_delete_incomplete",
      "We could not finish deleting your account. Nothing more is needed from you: please try again in a minute.",
      true,
    );
  }
}
