"use client";

import * as React from "react";
import { ClerkProvider } from "@clerk/nextjs";
import { shadcn } from "@clerk/themes";

/**
 * Clerk's shadcn theme is driven by the app's CSS variables (--background,
 * --primary, ...), so it follows the next-themes dark/light class on <html>
 * without any extra wiring.
 */
export function AppClerkProvider({ children }: { children: React.ReactNode }) {
  return <ClerkProvider appearance={{
        theme: shadcn,
        cssLayerName: "clerk",
        options: { socialButtonsVariant: "blockButton" },
      }}>{children}</ClerkProvider>;
}
