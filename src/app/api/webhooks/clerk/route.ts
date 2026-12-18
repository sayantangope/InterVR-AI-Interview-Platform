import type { NextRequest } from "next/server";
import { verifyWebhook } from "@clerk/nextjs/webhooks";
import { connectDb } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { handleClerkWebhook } from "@/modules/profile-resume/clerk-webhook";

// Public route (no session): authenticity comes from the signature, checked
// with CLERK_WEBHOOK_SIGNING_SECRET by verifyWebhook.
export async function POST(req: NextRequest) {
  return handleClerkWebhook(req, {
    verify: verifyWebhook,
    connect: connectDb,
    removeFiles: (userId) => getStorage().removeUserFiles(userId),
  });
}
