import type { SignIn } from "@clerk/nextjs";
import type { ComponentProps } from "react";

type Appearance = NonNullable<ComponentProps<typeof SignIn>["appearance"]>;

/**
 * Card styling that matches the previous AuthForm (rounded-3xl card, border,
 * translucent background, primary button). Colours come from the app's CSS
 * variables through Clerk's shadcn theme, so dark/light just works.
 */
export const authCardAppearance: Appearance = {
  elements: {
    rootBox: "w-full max-w-md",
    cardBox: "w-full shadow-none",
    card: "bg-background/70 border border-border rounded-3xl p-8 shadow-xl",
    headerTitle: "text-2xl font-bold text-foreground",
    headerSubtitle: "text-sm text-muted-foreground",
    socialButtonsBlockButton:
      "bg-background border border-border text-foreground font-semibold rounded-xl py-3 hover:bg-muted",
    formButtonPrimary:
      "bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl py-3 shadow-md",
    footerActionLink: "text-primary font-semibold hover:text-primary/80",
  },
};
