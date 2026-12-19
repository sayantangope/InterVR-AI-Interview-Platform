import { mock } from "node:test";

/**
 * `server-only` throws when imported outside a server bundle. Call this at the
 * top of a test file, then load the module under test with a dynamic import.
 */
export function stubServerOnly() {
  mock.module("server-only", { exports: { default: {} } } as unknown as Parameters<typeof mock.module>[1]);
}
