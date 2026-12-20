import Link from "next/link";
import { Hexagon } from "lucide-react";
import { getSessionUserId } from "@/lib/auth/session";
import { NavLinks } from "./NavLinks";

export async function Navbar() {
  const userId = await getSessionUserId();

  return (
    <header className="sticky top-0 z-50 w-full bg-background/60 backdrop-blur-md border-b border-border shadow-sm">
      <div className="flex w-full h-16 items-center justify-between px-4 lg:px-8">
        <Link href={userId ? "/dashboard" : "/"} className="flex items-center gap-2 group">
          <div className="relative flex items-center justify-center h-8 w-8 rounded-lg bg-primary/20 text-primary group-hover:bg-primary/30 transition-colors">
            <Hexagon className="h-5 w-5" />
          </div>
          <span className="text-xl font-bold tracking-tight text-foreground">
            Inter<span className="text-primary">VR</span>
          </span>
        </Link>

        <NavLinks isSignedIn={Boolean(userId)} />
      </div>
    </header>
  );
}
