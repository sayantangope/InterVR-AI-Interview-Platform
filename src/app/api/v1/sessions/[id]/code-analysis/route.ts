import { withRoute, idempotencyKey, readJson } from "@/lib/api/route";
import { requireSessionOwner } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { codeAnalysisRequestSchema } from "@/modules/grading/schemas";
import { analyzeCode } from "@/modules/grading/service";

export const POST = withRoute<{ id: string }>(
  "sessions.code-analysis",
  async (req, { params }) => {
    const { userId, session } = await requireSessionOwner(params.id);
    await enforceRateLimit("grade", userId);
    const input = codeAnalysisRequestSchema.parse(await readJson(req));
    const analysis = await analyzeCode(userId, session, input, { idempotencyKey: idempotencyKey(req) });
    return ok({ analysis });
  },
  { sessionParam: "id" },
);
