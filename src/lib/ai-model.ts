/**
 * Gemini model used by every AI route. Google retires model names, so it can
 * be overridden with GEMINI_MODEL without a code change.
 */
export const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
