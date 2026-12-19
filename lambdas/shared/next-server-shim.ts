// The Lambda bundles alias "next/server" to this file (see infra/lib/jobs-stack.ts).
// Shared code only needs JSON responses (src/lib/errors.ts) and after() (src/lib/queue.ts, never called here).
export const NextResponse = {
  json: (body: unknown, init?: ResponseInit) => Response.json(body, init),
};
export const after = (task: () => unknown) => void task();
