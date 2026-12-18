import type { ProfileDoc } from "@/models";
import type { ClerkProfileFields } from "./clerk-profile";

type ProfileLike = Pick<ProfileDoc, "userId" | "onboardingCompleted">;

/**
 * Fallback for when the Clerk webhook has not arrived yet (e.g. local dev
 * without a tunnel): reuse the profile if it exists, otherwise create it from
 * the signed-in Clerk user. Safe to race with the webhook (upsert).
 */
export function makeGetOrCreateProfile<P extends ProfileLike>(deps: {
  getProfile: (userId: string) => Promise<P | null>;
  loadClerkFields: () => Promise<ClerkProfileFields>;
  upsert: (userId: string, fields: ClerkProfileFields) => Promise<P | null>;
}) {
  return async function getOrCreateProfile(userId: string): Promise<P> {
    const existing = await deps.getProfile(userId);
    if (existing) return existing;
    const created = await deps.upsert(userId, await deps.loadClerkFields());
    if (!created) throw new Error("Could not create profile");
    return created;
  };
}
