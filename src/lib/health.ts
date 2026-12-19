export interface HealthReport {
  status: "ok" | "degraded";
  checks: { mongodb: "up" | "down" };
}

/**
 * Runs the dependency checks behind GET /api/health. The ping is injected so
 * the logic is testable without a database. Never carries error text: the
 * endpoint is public.
 */
export async function checkHealth(
  pingMongo: () => Promise<unknown>,
  timeoutMs = 2000,
): Promise<HealthReport> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      pingMongo(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
      }),
    ]);
    return { status: "ok", checks: { mongodb: "up" } };
  } catch {
    return { status: "degraded", checks: { mongodb: "down" } };
  } finally {
    clearTimeout(timer);
  }
}
