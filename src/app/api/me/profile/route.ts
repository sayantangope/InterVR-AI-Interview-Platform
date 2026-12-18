import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, toErrorResponse } from "@/lib/auth/guards";
import { getLatestResume, updateEditableProfile } from "@/modules/profile-resume/repo";
import { toClientProfile } from "@/modules/profile-resume/serializers";
import { getOrCreateProfile } from "@/modules/profile-resume/service";

// Only the editable profile fields (PRD 4 write rules). strictObject rejects
// anything else, e.g. plan or credits, with a 400.
const patchSchema = z.strictObject({
  fullName: z.string().trim().min(2).max(200).optional(),
  institutionName: z.string().trim().min(2).max(200).optional(),
  yearOfStudy: z.string().trim().min(1).max(50).optional(),
  cgpa: z.number().min(0).max(10).optional(),
  country: z.string().trim().min(2).max(100).optional(),
  state: z.string().trim().min(2).max(100).optional(),
  techStack: z.string().trim().min(1).max(500).optional(),
  onboardingCompleted: z.boolean().optional(),
});

export async function GET() {
  try {
    const { userId } = await requireUser();
    const profile = await getOrCreateProfile(userId);
    const resume = await getLatestResume(userId);
    return NextResponse.json({ profile: toClientProfile(profile, resume) });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { userId } = await requireUser();
    const input = patchSchema.parse(await req.json().catch(() => null));
    await getOrCreateProfile(userId); // make sure the document exists
    const updated = await updateEditableProfile(userId, input);
    const resume = await getLatestResume(userId);
    return NextResponse.json({ profile: toClientProfile(updated!, resume) });
  } catch (err) {
    return toErrorResponse(err);
  }
}
