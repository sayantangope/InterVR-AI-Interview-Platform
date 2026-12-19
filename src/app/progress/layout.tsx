import { requireOnboardedUser } from "@/lib/auth/page-guards";

export default async function ProgressLayout({ children }: { children: React.ReactNode }) {
  await requireOnboardedUser();
  return <>{children}</>;
}
