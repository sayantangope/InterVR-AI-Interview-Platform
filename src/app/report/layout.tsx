import { requireOnboardedUser } from "@/lib/auth/page-guards";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requireOnboardedUser();
  return <>{children}</>;
}
