import type { ZodType } from "zod";

/** The AI provider answered, but not with something we can use (a 502, not the client's fault). */
export class ModelOutputError extends Error {
  constructor(message = "The AI service returned an unusable response.") {
    super(message);
    this.name = "ModelOutputError";
  }
}

/**
 * Parses and validates a model's JSON reply. Any failure becomes a
 * ModelOutputError, so route code never mistakes it for a bad client request.
 * (Fence stripping is a stop-gap until generateObject lands, P9.)
 */
export function parseModelJson<T>(schema: ZodType<T>, text: string): T {
  const cleaned = text
    .replace(/```json\n?/g, "")
    .replace(/```\n?/g, "")
    .trim();
  let raw: unknown;
  try {
    raw = JSON.parse(cleaned);
  } catch {
    throw new ModelOutputError();
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ModelOutputError();
  return parsed.data;
}
