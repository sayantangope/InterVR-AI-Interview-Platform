import "server-only";
import { currentUser } from "@clerk/nextjs/server";
import { connectDb } from "@/lib/db";
import { fieldsFromClerkUser } from "./clerk-profile";
import { makeGetOrCreateProfile } from "./get-or-create";
import { getProfile, upsertProfileFromClerk } from "./repo";

const create = makeGetOrCreateProfile({
  getProfile,
  loadClerkFields: async () => {
    const user = await currentUser();
    return user ? fieldsFromClerkUser(user) : {};
  },
  upsert: upsertProfileFromClerk,
});

export async function getOrCreateProfile(userId: string) {
  await connectDb();
  return create(userId);
}
