import "server-only";
import { redirect } from "next/navigation";
import { getOrCreateProfile } from "@/modules/profile-resume/service";
import { getSessionUserId } from "./session";

/** For server layouts of signed-in pages: sign-in required, onboarding finished. */
export async function requireOnboardedUser() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");
  const profile = await getOrCreateProfile(userId);
  if (!profile.onboardingCompleted) redirect("/onboarding");
  return { userId, profile };
}

/** For /onboarding: sign-in required; people who already finished go to the dashboard. */
export async function requireNotOnboarded() {
  const userId = await getSessionUserId();
  if (!userId) redirect("/login");
  const profile = await getOrCreateProfile(userId);
  if (profile.onboardingCompleted) redirect("/dashboard");
  return { userId, profile };
}
