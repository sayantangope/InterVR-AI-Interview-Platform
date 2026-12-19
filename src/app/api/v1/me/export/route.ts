import { withRoute } from "@/lib/api/route";
import { requireUser } from "@/lib/auth/guards";
import { enforceRateLimit } from "@/lib/rate-limit";
import { exportMyData } from "@/modules/identity/service";

/** Download everything we hold about the caller as a JSON file (PRD 1.5: export my data). */
export const GET = withRoute("me.export", async () => {
  const { userId } = await requireUser();
  await enforceRateLimit("export", userId);
  const data = await exportMyData(userId);
  const day = data.exportedAt.slice(0, 10);
  // A file, not the usual { data } envelope: the user saves exactly what is in it.
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="intervr-export-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
});
