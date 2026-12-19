import Link from "next/link";
import { SignIn } from "@clerk/nextjs";
import { authCardAppearance } from "@/components/auth-appearance";

export default function LoginPage() {
    return (
        <div className="flex-1 flex items-center justify-center py-12 px-4 relative overflow-hidden bg-background">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-primary/10 rounded-full blur-[100px] pointer-events-none" />

            <div className="relative z-10 flex flex-col items-center gap-4">
                <SignIn path="/login" signUpUrl="/signup" appearance={authCardAppearance} />
                <p className="text-sm text-muted-foreground">
                    Don&apos;t have an account?{" "}
                    <Link href="/signup" className="text-primary font-semibold hover:text-primary/80">Sign up</Link>
                </p>
            </div>
        </div>
    );
}
