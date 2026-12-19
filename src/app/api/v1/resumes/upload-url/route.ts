import { withRoute, readJson } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { resumeUploadSchema } from "@/modules/profile-resume/schemas";
import { createResumeUpload } from "@/modules/profile-resume/service";

/** Step 1 of a resume upload: the server picks the key and says where to PUT the file. */
export const POST = withRoute("resumes.upload-url", async (req) => {
  const { userId } = await requireUser();
  const input = resumeUploadSchema.parse(await readJson(req));
  return ok(await createResumeUpload(userId, input), { status: 201 });
});
