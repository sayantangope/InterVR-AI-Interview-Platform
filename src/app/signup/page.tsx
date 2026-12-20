import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthPage } from "@/components/auth/AuthCard";
import { SignupForm } from "@/components/auth/SignupForm";
import { getSessionUserId } from "@/lib/auth/session";
import { googleEnabled } from "@/modules/auth/service";

export const metadata = { title: "Create account | InterVR" };

export default async function SignupPage() {
  if (await getSessionUserId()) redirect("/dashboard");
  return (
    <AuthPage
      footer={
        <>
          Already have an account?{" "}
          <Link href="/login" className="text-primary font-semibold hover:text-primary/80">Sign in</Link>
        </>
      }
    >
      <SignupForm googleEnabled={googleEnabled()} />
    </AuthPage>
  );
}
