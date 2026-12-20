import Link from "next/link";
import { AuthPage } from "@/components/auth/AuthCard";
import { ResetForm } from "@/components/auth/ResetForm";

export const metadata = { title: "Choose a new password | InterVR" };

export default async function Page({ searchParams }: { searchParams: Promise<{ email?: string; sent?: string }> }) {
  const q = await searchParams;
  return (
    <AuthPage
      footer={
        <Link href="/login" className="text-primary font-semibold hover:text-primary/80">Back to sign in</Link>
      }
    >
      <ResetForm initialEmail={q.email ?? ""} sent={Boolean(q.sent)} />
    </AuthPage>
  );
}
