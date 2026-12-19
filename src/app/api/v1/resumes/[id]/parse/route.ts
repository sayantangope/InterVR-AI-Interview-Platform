import { withRoute } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { parseResume } from "@/modules/profile-resume/service";

/** Parses the uploaded resume with the LLM (runs inline for now; a queued 202 comes with the job queue). */
export const POST = withRoute<{ id: string }>("resumes.parse", async (_req, { params }) => {
  const { userId } = await requireUser();
  await parseResume(userId, params.id);
  return ok({ resumeId: params.id });
});
