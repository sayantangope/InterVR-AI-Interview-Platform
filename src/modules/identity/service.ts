import "server-only";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { clerkClient } from "@clerk/nextjs/server";
import { AppError } from "@/lib/errors";
import { updateProfile } from "../profile-resume/service";
import { AccountError, updateAccount as updateClerkAccount } from "./clerk-account";
import type { AccountUpdate } from "./schemas";

export { handleClerkWebhook } from "./clerk-webhook";
export { deleteAllUserData } from "./delete-user-data";

/** Updates name / username / password through Clerk's API (our own "account" form). */
export async function updateAccount(userId: string, input: AccountUpdate) {
  try {
    const clerk = await clerkClient();
    const result = await updateClerkAccount(clerk.users, userId, input);
    // Keep our own profile's display name in step with Clerk's.
    if (input.name !== undefined) await updateProfile(userId, { fullName: input.name });
    return { ...result, name: input.name ?? null };
  } catch (err) {
    if (err instanceof AccountError) throw new AppError(err.status, "account_error", err.message);
    if (isClerkAPIResponseError(err)) {
      // Clerk's messages are written for users ("That username is taken", weak password...).
      const message = err.errors?.[0]?.longMessage || err.errors?.[0]?.message;
      throw new AppError(422, "clerk_rejected", message || "Clerk could not update your account.");
    }
    throw err;
  }
}
