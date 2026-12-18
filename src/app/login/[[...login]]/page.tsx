import { SignIn } from "@clerk/nextjs";
import { authCardAppearance } from "@/components/auth-appearance";

export default function LoginPage() {
    return (
        <div className="flex-1 flex items-center justify-center py-12 px-4 relative overflow-hidden bg-background">
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-primary/10 rounded-full blur-[100px] pointer-events-none" />

            <SignIn path="/login" signUpUrl="/signup" appearance={authCardAppearance} />
        </div>
    );
}
