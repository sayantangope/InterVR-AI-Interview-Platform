import type { ProfileDoc } from "@/models";
import type { IdentityFields } from "./identity-fields";

type ProfileLike = Pick<ProfileDoc, "userId" | "onboardingCompleted">;

/**
 * The profile is created the first time a signed-in person is seen: reuse it if it
 * exists, otherwise create it from their Cognito email and name. Safe to race (upsert).
 */
export function makeGetOrCreateProfile<P extends ProfileLike>(deps: {
  getProfile: (userId: string) => Promise<P | null>;
  loadIdentityFields: () => Promise<IdentityFields>;
  upsert: (userId: string, fields: IdentityFields) => Promise<P | null>;
}) {
  return async function getOrCreateProfile(userId: string): Promise<P> {
    const existing = await deps.getProfile(userId);
    if (existing) return existing;
    const created = await deps.upsert(userId, await deps.loadIdentityFields());
    if (!created) throw new Error("Could not create profile");
    return created;
  };
}
