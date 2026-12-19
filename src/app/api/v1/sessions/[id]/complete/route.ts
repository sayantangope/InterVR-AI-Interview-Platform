import { NextResponse } from "next/server";
import { withRoute } from "@/lib/api/route";
import { requireSessionOwner } from "@/lib/auth/guards";
import { ok, unavailable } from "@/lib/errors";
import { log } from "@/lib/logger";
import { enqueueJob } from "@/jobs";
import { changeStatus } from "@/modules/interview-session/service";
import { requestReport } from "@/modules/reporting/service";

export const maxDuration = 60; // inline jobs run after the response, within this budget

/** Ends the interview and queues the report: 202 while it generates, 200 if it already exists. */
export const POST = withRoute<{ id: string }>(
  "sessions.complete",
  async (_req, { params }) => {
    const { userId, session } = await requireSessionOwner(params.id);
    const result = await requestReport(userId, session);
    if (result.status === "completed") return ok(result);

    if (result.enqueue) {
      try {
        await enqueueJob({ type: "interview.completed", userId, sessionId: params.id });
      } catch (err) {
        log().error({ errorType: err instanceof Error ? err.name : "unknown" }, "could not queue the report job");
        await changeStatus(userId, params.id, ["grading"], "report_failed").catch(() => {});
        throw unavailable("We couldn't start your report. Please try again.");
      }
    }
    return NextResponse.json({ data: { status: "grading" } }, { status: 202 });
  },
  { sessionParam: "id" },
);
