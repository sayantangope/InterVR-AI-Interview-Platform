import { NextRequest, NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { jsonError, requireUser, toErrorResponse } from "@/lib/auth/guards";
import { getStorage, newResumeKey } from "@/lib/storage";
import { createResume } from "@/modules/profile-resume/repo";

const MAX_BYTES = 5 * 1024 * 1024;

/** Upload a resume PDF. The server validates it and picks the storage key. */
export async function POST(req: NextRequest) {
  try {
    const { userId } = await requireUser();
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return jsonError(400, "Please attach your resume as a PDF.");
    if (file.size === 0) return jsonError(400, "That file is empty.");
    if (file.size > MAX_BYTES) return jsonError(413, "Your resume must be 5 MB or smaller.", "too_large");

    const bytes = Buffer.from(await file.arrayBuffer());
    // MIME types are client-supplied, so also check the PDF magic bytes.
    if (file.type !== "application/pdf" || bytes.subarray(0, 5).toString("latin1") !== "%PDF-") {
      return jsonError(415, "Please upload a PDF file.", "unsupported_type");
    }

    await connectDb();
    const key = newResumeKey(userId);
    await getStorage().put(key, bytes);
    const resume = await createResume(userId, key);
    return NextResponse.json({ resumeId: String(resume._id) }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
