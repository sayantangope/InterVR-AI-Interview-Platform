import { withRoute, readJson } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { ok } from "@/lib/errors";
import { createSessionSchema } from "@/modules/interview-session/schemas";
import { createSession, listRecentSessions, toSessionListItems } from "@/modules/interview-session/service";
import { reportsBySession } from "@/modules/reporting/service";

/** Create a session. The server sets status 'pending' and no questions (P15). */
export const POST = withRoute("sessions.create", async (req) => {
  const { userId } = await requireUser();
  const input = createSessionSchema.parse(await readJson(req));
  return ok(await createSession(userId, input), { status: 201 });
});

/** The user's 10 most recent sessions, each with its report score if there is one. */
export const GET = withRoute("sessions.list", async () => {
  const { userId } = await requireUser();
  const sessions = await listRecentSessions(userId, 10);
  const reports = await reportsBySession(
    userId,
    sessions.map((s) => String(s._id)),
  );
  return ok({ sessions: toSessionListItems(sessions, reports) });
});
