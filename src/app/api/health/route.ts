import { NextResponse } from "next/server";
import { connectDb } from "@/lib/db";
import { checkHealth } from "@/lib/health";
import { log } from "@/lib/logger";

// Public on purpose (CLAUDE.md): no auth, no data, no error details.
export const dynamic = "force-dynamic";

/** Cheap liveness ping (no database); the dashboard uses it to show latency. */
export async function HEAD() {
  return new NextResponse(null, { status: 200 });
}

/** Readiness: can we reach MongoDB? 200 when yes, 503 when not. */
export async function GET() {
  const report = await checkHealth(async () => {
    const mongoose = await connectDb();
    return mongoose.connection.db!.admin().ping();
  });
  if (report.status !== "ok") log().error({ checks: report.checks }, "health check failed");
  return NextResponse.json(report, {
    status: report.status === "ok" ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
