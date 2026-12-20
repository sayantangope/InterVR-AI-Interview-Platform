import { NextResponse } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Next 16 uses proxy.ts (middleware.ts is deprecated). Signed-out visitors to
// these pages are sent to /login. The onboardingCompleted redirect is done in
// server layouts (src/lib/auth/page-guards.ts) because it reads MongoDB.
// API routes are not redirected here: each one uses the guards and answers
// with JSON 401/403/404 instead.
const isProtectedPage = createRouteMatcher([
  "/dashboard(.*)",
  "/progress(.*)",
  "/interview(.*)",
  "/report(.*)",
  "/profile(.*)",
  "/onboarding(.*)",
]);

// Troubleshooting only: CLERK_DEBUG=true makes Clerk log what the middleware decides for each
// request. The output can include request details, so switch it on briefly and off again.
// Read directly (not through getEnv) so a bad unrelated variable can never break every request.
const debug = process.env.CLERK_DEBUG === "true";

export default clerkMiddleware(async (auth, req) => {
  if (isProtectedPage(req)) await auth.protect();
  // Signed-in users never see the landing page: send them to the dashboard.
  if (req.nextUrl.pathname === "/") {
    const { userId } = await auth();
    if (userId) return NextResponse.redirect(new URL("/dashboard", req.url));
  }
}, { debug });

export const config = {
  matcher: [
    // Skip Next internals and static files, unless found in search params.
    "/((?!_next|ingest|monitoring|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest|glb|wasm)).*)",
    "/(api|trpc)(.*)",
  ],
};
