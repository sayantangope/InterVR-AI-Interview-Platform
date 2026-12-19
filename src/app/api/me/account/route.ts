import { NextRequest, NextResponse } from "next/server";
import { clerkClient } from "@clerk/nextjs/server";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { requireUser, toErrorResponse } from "@/lib/auth/guards";
import { updateEditableProfile } from "@/modules/profile-resume/repo";
import { AccountError, accountUpdateSchema, updateAccount } from "@/modules/account/clerk-account";

/** Update username / password through Clerk's API (our own "account" form). */
export async function PATCH(req: NextRequest) {
  try {
    const { userId } = await requireUser();
    const input = accountUpdateSchema.parse(await req.json().catch(() => null));
    const clerk = await clerkClient();
    const result = await updateAccount(clerk.users, userId, input);
    // Keep our own profile's display name in step with Clerk's.
    if (input.name !== undefined) await updateEditableProfile(userId, { fullName: input.name });
    return NextResponse.json({ ...result, name: input.name ?? null });
  } catch (err) {
    if (err instanceof AccountError) {
      return NextResponse.json({ error: err.message, code: "account_error" }, { status: err.status });
    }
    if (isClerkAPIResponseError(err)) {
      // Clerk's messages are written for users ("That username is taken", weak password...).
      const message = err.errors?.[0]?.longMessage || err.errors?.[0]?.message;
      return NextResponse.json(
        { error: message || "Clerk could not update your account.", code: "clerk_rejected" },
        { status: 422 },
      );
    }
    return toErrorResponse(err);
  }
}
