import { z } from "zod";

/** Jobs carry ids only: handlers reload everything from the database. Kept free of server and Next imports so Lambdas can use it. */
export const jobSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("interview.completed"),
    userId: z.string().min(1).max(128),
    sessionId: z.string().regex(/^[a-f0-9]{24}$/),
  }),
]);
export type Job = z.infer<typeof jobSchema>;
