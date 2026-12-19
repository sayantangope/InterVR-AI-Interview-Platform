import { withRoute, readJson } from "@/lib/api/route";
import { requireSessionOwner } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { integrityEventsSchema } from "@/modules/integrity/schemas";
import { recordEvents } from "@/modules/integrity/service";

/** Batched proctoring events (browser and gaze), sent every 5-10 s. */
export const POST = withRoute<{ id: string }>(
  "sessions.integrity-events",
  async (req, { params }) => {
    const { userId } = await requireSessionOwner(params.id);
    const { events } = integrityEventsSchema.parse(await readJson(req));
    return ok({ stored: await recordEvents(userId, params.id, events) });
  },
  { sessionParam: "id" },
);
