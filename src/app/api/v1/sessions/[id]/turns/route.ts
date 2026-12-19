import { withRoute, idempotencyKey, readJson } from "@/lib/api/route";
import { requireSessionOwner } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { turnSchema } from "@/modules/grading/schemas";
import { gradeTurn } from "@/modules/grading/service";

/** Submit an answer. The question, rubric and profile come from the database, never the client. */
export const POST = withRoute<{ id: string }>(
  "sessions.turns",
  async (req, { params }) => {
    const { userId, session } = await requireSessionOwner(params.id);
    await enforceRateLimit("grade", userId);
    const input = turnSchema.parse(await readJson(req));
    const grading = await gradeTurn(userId, session, input, {
      idempotencyKey: idempotencyKey(req),
      signal: req.signal,
    });
    return ok({ grading });
  },
  { sessionParam: "id" },
);
