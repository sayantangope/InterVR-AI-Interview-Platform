import { z } from "zod";

/**
 * POST .../tts body. The voice is chosen by the server from the interviewer
 * (never a client-supplied voice id). Extra keys are ignored.
 */
export const ttsSchema = z.object({
  text: z.string().trim().min(1).max(1000),
  interviewer: z.enum(["male", "female"]).optional(),
});
export type TtsInput = z.infer<typeof ttsSchema>;
