"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useAuth, useSessionUser } from "./AuthProvider";
import { ModeToggle } from "./ModeToggle";

interface NavLinksProps {
  isSignedIn: boolean;
}

export function NavLinks({ isSignedIn }: NavLinksProps) {
  const pathname = usePathname();
  const user = useSessionUser();
  const { signOut } = useAuth();
  const initials = (user?.name || user?.email || "U").trim().charAt(0).toUpperCase();

  return (
    <div className="flex items-center gap-4">
      <ModeToggle />
      {isSignedIn ? (
        <>
          {pathname !== "/dashboard" && (
            <Link
              href="/dashboard"
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              Dashboard
            </Link>
          )}
          {pathname !== "/progress" && (
            <Link
              href="/progress"
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              Progress
            </Link>
          )}
          {/* Avatar goes straight to the profile page; on /profile itself it is hidden and the Dashboard link shows instead. */}
          {pathname !== "/profile" && (
            <Link href="/profile" aria-label="Open your profile" className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              <Avatar className="h-8 w-8">
                <AvatarFallback>{initials}</AvatarFallback>
              </Avatar>
            </Link>
          )}
          <button
            type="button"
            onClick={() => void signOut()}
            aria-label="Sign out"
            title="Sign out"
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </>
      ) : (
        <>
          {pathname !== "/login" && (
            <Link
              href="/login"
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              Log in
            </Link>
          )}
          {pathname !== "/signup" && (
            <Link
              href="/signup"
              className="hidden sm:inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground shadow hover:bg-primary/90 h-9 px-4 py-2"
            >
              Get Started
            </Link>
          )}
        </>
      )}
    </div>
  );
}
