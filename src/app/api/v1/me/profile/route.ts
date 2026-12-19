import { withRoute, readJson } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { profilePatchSchema } from "@/modules/profile-resume/schemas";
import { getProfileView, updateProfile } from "@/modules/profile-resume/service";

export const GET = withRoute("me.profile.get", async () => {
  const { userId } = await requireUser();
  return ok({ profile: await getProfileView(userId) });
});

export const PATCH = withRoute("me.profile.update", async (req) => {
  const { userId } = await requireUser();
  const input = profilePatchSchema.parse(await readJson(req));
  return ok({ profile: await updateProfile(userId, input) });
});
