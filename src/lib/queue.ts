import "server-only";
import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { after } from "next/server";
import { z } from "zod";
import { getEnv } from "./env";

/** Jobs carry ids only: handlers reload everything from the database. */
export const jobSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("interview.completed"),
    userId: z.string().min(1).max(128),
    sessionId: z.string().regex(/^[a-f0-9]{24}$/),
  }),
]);
export type Job = z.infer<typeof jobSchema>;

export interface JobContext {
  attempt: number;
  maxAttempts: number;
}
export type JobRunner = (job: Job, ctx: JobContext) => Promise<void>;

type Scheduler = (task: () => Promise<void>) => void;
const defaultScheduler: Scheduler = (task) => after(task);
let scheduler: Scheduler = defaultScheduler;

/** Tests run inline jobs immediately instead of after the response. */
export function setInlineSchedulerForTests(next: Scheduler | null) {
  scheduler = next ?? defaultScheduler;
}

let sqs: SQSClient | null = null;

/**
 * Publish a job: run it in-process after the response (JOBS_MODE=inline), or
 * send it to Amazon SQS where a Lambda worker runs it (JOBS_MODE=sqs).
 */
export async function enqueue(input: Job, runInline: JobRunner): Promise<void> {
  const job = jobSchema.parse(input);
  const env = getEnv();
  if (env.JOBS_MODE === "sqs") {
    sqs ??= new SQSClient({ region: env.AWS_REGION });
    await sqs.send(new SendMessageCommand({ QueueUrl: env.JOBS_QUEUE_URL, MessageBody: JSON.stringify(job) }));
    return;
  }
  scheduler(() => runInline(job, { attempt: 1, maxAttempts: 1 }));
}
