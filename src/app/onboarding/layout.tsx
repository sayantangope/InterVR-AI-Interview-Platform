import { requireNotOnboarded } from "@/lib/auth/page-guards";

export default async function OnboardingLayout({ children }: { children: React.ReactNode }) {
  await requireNotOnboarded();
  return <>{children}</>;
}
