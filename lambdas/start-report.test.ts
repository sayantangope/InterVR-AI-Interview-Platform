import assert from "node:assert/strict";
import test from "node:test";
import type { SQSEvent } from "aws-lambda";
import { createHandler } from "./start-report";

const ARN = "arn:aws:states:ap-south-1:123456789012:stateMachine:report";
const SESSION = "507f1f77bcf86cd799439011";
const record = (messageId: string, body: unknown) =>
  ({ messageId, body: typeof body === "string" ? body : JSON.stringify(body) }) as SQSEvent["Records"][number];
const job = { type: "interview.completed", userId: "user_a", sessionId: SESSION };

test("starts one execution per message, named after the session and the message", async () => {
  const sent: { input: { name: string; input: string; stateMachineArn: string } }[] = [];
  const handler = createHandler({ send: async (c) => void sent.push(c as never) }, ARN);
  const res = await handler({ Records: [record("m-1", job)] });
  assert.deepEqual(res.batchItemFailures, []);
  assert.equal(sent[0].input.name, `${SESSION}-m-1`);
  assert.equal(sent[0].input.stateMachineArn, ARN);
  assert.deepEqual(JSON.parse(sent[0].input.input), { userId: "user_a", sessionId: SESSION });
});

test("a redelivered message (ExecutionAlreadyExists) counts as done", async () => {
  const handler = createHandler(
    { send: async () => { throw Object.assign(new Error("exists"), { name: "ExecutionAlreadyExists" }); } },
    ARN,
  );
  assert.deepEqual((await handler({ Records: [record("m-1", job)] })).batchItemFailures, []);
});

test("a bad body or a failing start is reported as a batch item failure, others still run", async () => {
  const started: string[] = [];
  const handler = createHandler(
    {
      send: async (c) => {
        const name = (c as unknown as { input: { name: string } }).input.name;
        if (name.endsWith("m-3")) throw new Error("throttled");
        started.push(name);
      },
    },
    ARN,
  );
  const errors = console.error;
  console.error = () => {};
  try {
    const res = await handler({
      Records: [record("m-1", "not json"), record("m-2", job), record("m-3", job), record("m-4", { ...job, extra: 1 })],
    });
    assert.deepEqual(res.batchItemFailures.map((f) => f.itemIdentifier), ["m-1", "m-3", "m-4"]);
  } finally {
    console.error = errors;
  }
  assert.deepEqual(started, [`${SESSION}-m-2`]);
});
