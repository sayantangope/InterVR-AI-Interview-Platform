import { z } from "zod";
import { JD_MAX_CHARS } from "@/lib/interview/jd";

export const DIFFICULTIES = ["Easy (Intern)", "Medium (Junior/Mid)", "Hard (Senior)"] as const;
export const DURATIONS = ["Short (15m)", "Medium (30m)", "Long (45m)"] as const;
export const TONES = ["Strict", "Casual", "Friendly"] as const;

/** Questions per duration (matches the old generate-questions logic). */
export function questionCountFor(duration: string): number {
  return duration === "Short (15m)" ? 5 : duration === "Medium (30m)" ? 10 : 15;
}

/** POST /api/v1/sessions body. The server decides everything else (status, questions). */
export const createSessionSchema = z.strictObject({
  topics: z.array(z.string().trim().min(1).max(100)).min(1).max(10),
  difficulty: z.enum(DIFFICULTIES),
  duration: z.enum(DURATIONS),
  tone: z.enum(TONES),
  interviewer: z.enum(["male", "female"]),
  /** Optional pasted job description; blank becomes "not set". */
  jdText: z
    .string()
    .trim()
    .max(JD_MAX_CHARS)
    .optional()
    .transform((s) => s || undefined),
});
export type CreateSessionInput = z.infer<typeof createSessionSchema>;
