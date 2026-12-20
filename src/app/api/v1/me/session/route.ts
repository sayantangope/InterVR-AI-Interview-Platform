import { withRoute } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { getOrCreateProfile } from "@/modules/profile-resume/service";

/** Who is signed in (id, email, display name) for the navbar and monitoring. 401 when signed out. */
export const GET = withRoute("me.session", async () => {
  const { userId } = await requireUser();
  const profile = await getOrCreateProfile(userId);
  return ok({ userId, email: profile.email ?? null, name: profile.name ?? null }, { headers: { "Cache-Control": "no-store" } });
});
