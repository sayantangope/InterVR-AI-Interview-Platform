import { clerkSetup } from "@clerk/testing/playwright";

/**
 * Fetches a Clerk testing token (it bypasses bot protection) for the signed-in
 * test. Skipped unless a Clerk test user is configured, so the public-surface
 * tests run anywhere without Clerk access.
 */
export default async function globalSetup() {
  const configured =
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY && process.env.E2E_CLERK_USER_EMAIL;
  if (!configured) return;
  await clerkSetup();
}
