import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { connectDb } from "@/lib/db";
import { requireUser, toErrorResponse } from "@/lib/auth/guards";
import { getStorage, newResumeKey } from "@/lib/storage";
import { createResume } from "@/modules/profile-resume/repo";

const MAX_BYTES = 5 * 1024 * 1024;

const bodySchema = z.strictObject({
  contentType: z.literal("application/pdf"),
  size: z.number().int().min(1).max(MAX_BYTES),
});

/**
 * Step 1 of a resume upload. The server picks the storage key, records the
 * Resume (status "uploaded") and returns where the browser should PUT the file.
 * With S3 that is a presigned URL (5 minutes, type and length signed); with the
 * local driver it is this app's own authenticated PUT route.
 */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await requireUser();
    const { size, contentType } = bodySchema.parse(await req.json().catch(() => null));
    await connectDb();

    const key = newResumeKey(userId);
    const presigned = await getStorage().presignPut(key, contentType, size);
    const resume = await createResume(userId, key);
    const resumeId = String(resume._id);

    return NextResponse.json(
      {
        resumeId,
        url: presigned?.url ?? `/api/resumes/${resumeId}/file`,
        headers: presigned?.headers ?? { "Content-Type": contentType },
      },
      { status: 201 },
    );
  } catch (err) {
    return toErrorResponse(err);
  }
}
