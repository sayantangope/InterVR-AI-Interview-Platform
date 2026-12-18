import { requireOnboardedUser } from "@/lib/auth/page-guards";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireOnboardedUser();
  return <div>{children}</div>;
}
