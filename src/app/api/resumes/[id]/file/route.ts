import { NextRequest, NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { jsonError, requireUser, toErrorResponse } from "@/lib/auth/guards";
import { getStorage, isResumeKeyOwnedBy } from "@/lib/storage";
import { getResume } from "@/modules/profile-resume/repo";

const MAX_BYTES = 5 * 1024 * 1024;

/**
 * Upload target for STORAGE_DRIVER=local only (S3 uses presigned URLs and the
 * browser never reaches this route). Same limits as the S3 path.
 */
export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { userId } = await requireUser();
    if (getEnv().STORAGE_DRIVER !== "local") return jsonError(404, "Not found.", "not_found");

    const { id } = await ctx.params;
    await connectDb();
    const resume = await getResume(userId, id);
    // Only a freshly created resume can receive a file, and only once.
    if (!resume || resume.status !== "uploaded" || !isResumeKeyOwnedBy(resume.storageKey, userId)) {
      return jsonError(404, "Resume not found.", "not_found");
    }

    if (req.headers.get("content-type") !== "application/pdf") {
      return jsonError(415, "Please upload a PDF file.", "unsupported_type");
    }
    const declared = Number(req.headers.get("content-length") ?? "0");
    if (declared > MAX_BYTES) return jsonError(413, "Your resume must be 5 MB or smaller.", "too_large");

    const bytes = Buffer.from(await req.arrayBuffer());
    if (bytes.length === 0) return jsonError(400, "That file is empty.");
    if (bytes.length > MAX_BYTES) return jsonError(413, "Your resume must be 5 MB or smaller.", "too_large");
    if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") {
      return jsonError(415, "Please upload a PDF file.", "unsupported_type");
    }

    await getStorage().put(resume.storageKey, bytes);
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
