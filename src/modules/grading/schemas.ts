import { z } from "zod";

// The client says WHICH question it answered; the question text, rubric and
// candidate profile always come from the database (P5). The session id comes
// from the URL path, never the body.
export const turnSchema = z.strictObject({
  questionIndex: z.number().int().min(0).max(100),
  answer: z.string().trim().min(1).max(20_000),
  isFollowup: z.boolean().optional(),
});
export type TurnInput = z.infer<typeof turnSchema>;

export const codeAnalysisRequestSchema = z.strictObject({
  questionIndex: z.number().int().min(0).max(100),
  code: z.string().min(1).max(50_000),
  language: z.string().trim().min(1).max(50),
});
export type CodeAnalysisRequest = z.infer<typeof codeAnalysisRequestSchema>;
