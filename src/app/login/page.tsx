import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthPage } from "@/components/auth/AuthCard";
import { LoginForm } from "@/components/auth/LoginForm";
import { getSessionUserId } from "@/lib/auth/session";
import { safeNext } from "@/lib/auth/redirect";
import { googleEnabled } from "@/modules/auth/service";

type Search = { next?: string; email?: string; verified?: string; reset?: string; error?: string };

export const metadata = { title: "Sign in | InterVR" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Search> }) {
  const q = await searchParams;
  const next = safeNext(q.next);
  if (await getSessionUserId()) redirect(next);
  const notice = q.verified ? "Email confirmed. Sign in to continue." : q.reset ? "Password changed. Sign in with your new password." : "";
  const error =
    q.error === "google"
      ? "Google sign-in did not finish. Please try again."
      : q.error === "google_unavailable"
        ? "Google sign-in is not available right now. Use your email and password."
        : "";
  return (
    <AuthPage
      footer={
        <>
          Don&apos;t have an account?{" "}
          <Link href="/signup" className="text-primary font-semibold hover:text-primary/80">Sign up</Link>
        </>
      }
    >
      <LoginForm next={next} initialEmail={q.email ?? ""} notice={notice} initialError={error} googleEnabled={googleEnabled()} />
    </AuthPage>
  );
}
