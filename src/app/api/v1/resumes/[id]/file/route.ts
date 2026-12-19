import { NextResponse } from "next/server";
import { withRoute } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { storeLocalResumeFile } from "@/modules/profile-resume/service";

/** Upload target for STORAGE_DRIVER=local only. S3 uses presigned URLs and never reaches this. */
export const PUT = withRoute<{ id: string }>("resumes.file.put", async (req, { params }) => {
  const { userId } = await requireUser();
  await storeLocalResumeFile(userId, params.id, {
    contentType: req.headers.get("content-type"),
    declaredLength: Number(req.headers.get("content-length") ?? "0"),
    readBytes: async () => Buffer.from(await req.arrayBuffer()),
  });
  return new NextResponse(null, { status: 204 });
});
