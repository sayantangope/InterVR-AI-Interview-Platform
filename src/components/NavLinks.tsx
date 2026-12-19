"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { User as UserIcon } from "lucide-react";
import { ModeToggle } from "./ModeToggle";

interface NavLinksProps {
  isSignedIn: boolean;
}

export function NavLinks({ isSignedIn }: NavLinksProps) {
  const pathname = usePathname();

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
          {pathname !== "/profile" && (
            <Link
              href="/profile"
              className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              Profile
            </Link>
          )}
          {/* Clerk's "Manage account" is hidden: profile and account updates live on /profile. */}
          <UserButton
            appearance={{
              elements: { userButtonPopoverActionButton__manageAccount: { display: "none" } },
            }}
          >
            <UserButton.MenuItems>
              <UserButton.Link label="Profile" labelIcon={<UserIcon className="h-4 w-4" />} href="/profile" />
            </UserButton.MenuItems>
          </UserButton>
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
