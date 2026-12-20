import Link from "next/link";
import { AuthPage } from "@/components/auth/AuthCard";
import { ForgotForm } from "@/components/auth/ForgotForm";

export const metadata = { title: "Reset your password | InterVR" };

export default async function Page({ searchParams }: { searchParams: Promise<{ email?: string; sent?: string }> }) {
  const q = await searchParams;
  return (
    <AuthPage
      footer={
        <Link href="/login" className="text-primary font-semibold hover:text-primary/80">Back to sign in</Link>
      }
    >
      <ForgotForm initialEmail={q.email ?? ""} />
    </AuthPage>
  );
}
