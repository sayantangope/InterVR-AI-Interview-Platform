import { withRoute } from "@/lib/api/route";
import { requireSessionOwner } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { generateQuestions } from "@/modules/interview-session/service";

/** Generates the questions; only while the session is 'pending' or 'failed' (409 otherwise). */
export const POST = withRoute<{ id: string }>(
  "sessions.questions",
  async (_req, { params }) => {
    const { userId, session } = await requireSessionOwner(params.id);
    const { questionCount } = await generateQuestions(userId, session);
    return ok({ sessionId: params.id, questionCount });
  },
  { sessionParam: "id" },
);
