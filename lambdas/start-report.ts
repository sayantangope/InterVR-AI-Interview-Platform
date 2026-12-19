import { ExecutionAlreadyExists, SFNClient, StartExecutionCommand } from "@aws-sdk/client-sfn";
import type { SQSBatchResponse, SQSEvent } from "aws-lambda";
import { jobSchema } from "@/lib/job-schema";

type Starter = { send(command: StartExecutionCommand): Promise<unknown> };

/**
 * Reads "interview.completed" jobs from SQS and starts one Step Functions
 * execution each. The execution is named after the session and the SQS message
 * id, so a redelivered message cannot start the pipeline twice. A message that
 * cannot be parsed or started is reported back, so SQS retries it and, after
 * maxReceiveCount, moves it to the dead-letter queue.
 */
export function createHandler(sfn: Starter, stateMachineArn: string | undefined) {
  return async (event: SQSEvent): Promise<SQSBatchResponse> => {
    const batchItemFailures: SQSBatchResponse["batchItemFailures"] = [];
    for (const record of event.Records) {
      try {
        if (!stateMachineArn) throw new Error("STATE_MACHINE_ARN is not set");
        const job = jobSchema.parse(JSON.parse(record.body));
        await sfn.send(
          new StartExecutionCommand({
            stateMachineArn,
            name: `${job.sessionId}-${record.messageId}`.slice(0, 80),
            input: JSON.stringify({ userId: job.userId, sessionId: job.sessionId }),
          }),
        );
      } catch (error) {
        if (error instanceof ExecutionAlreadyExists || (error as { name?: string })?.name === "ExecutionAlreadyExists") {
          continue; // a redelivery of a message that already started its execution
        }
        // Never log the message body or the error message: they can hold ids tied to a person.
        console.error(JSON.stringify({ msg: "could not start the report pipeline", errorType: (error as Error)?.name ?? "unknown" }));
        batchItemFailures.push({ itemIdentifier: record.messageId });
      }
    }
    return { batchItemFailures };
  };
}

let handlerInstance: ReturnType<typeof createHandler> | undefined;
export const handler = (event: SQSEvent) =>
  (handlerInstance ??= createHandler(new SFNClient({}), process.env.STATE_MACHINE_ARN))(event);
