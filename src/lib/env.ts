import "server-only";
import { parseEnv, type Env } from "./env.core";

export { EnvError, type Env } from "./env.core";

/**
 * The validated server environment. This is the only place `process.env` is
 * read (ESLint enforces it). Validation happens on first use, not at import,
 * so `next build` and CI work without real secrets. It runs again on every
 * call (a few microseconds) so tests can change variables between calls.
 */
export function getEnv(): Env {
  return parseEnv(process.env);
}
