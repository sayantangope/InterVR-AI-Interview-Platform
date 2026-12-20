import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { parseEnv } from "./env.core";

const sent: unknown[] = [];
mock.module("server-only", { exports: { default: {} } } as unknown as Parameters<typeof mock.module>[1]);
mock.module("@aws-sdk/client-sqs", {
  exports: {
    SQSClient: class {
      send = async (cmd: unknown) => void sent.push(cmd);
    },
    SendMessageCommand: class {
      constructor(public input: unknown) {}
    },
  },
} as unknown as Parameters<typeof mock.module>[1]);

const SESSION = "507f1f77bcf86cd799439011";
const job = { type: "interview.completed", userId: "user_a", sessionId: SESSION } as const;
beforeEach(() => {
  sent.length = 0;
  delete process.env.JOBS_MODE;
  delete process.env.JOBS_QUEUE_URL;
});

test("inline mode hands the job to the scheduler with a single attempt", async () => {
  const q = await import("./queue");
  const ran: unknown[] = [];
  q.setInlineSchedulerForTests((task) => void task());
  await q.enqueue(job, async (j, ctx) => void ran.push([j, ctx]));
  q.setInlineSchedulerForTests(null);
  assert.deepEqual(ran, [[job, { attempt: 1, maxAttempts: 1 }]]);
  assert.equal(sent.length, 0);
});

test("sqs mode sends one message with the validated job body", async () => {
  process.env.JOBS_MODE = "sqs";
  process.env.JOBS_QUEUE_URL = "https://sqs.ap-south-1.amazonaws.com/123/jobs";
  const q = await import("./queue");
  await q.enqueue(job, async () => assert.fail("must not run inline"));
  assert.equal(sent.length, 1);
  const input = (sent[0] as { input: { QueueUrl: string; MessageBody: string } }).input;
  assert.equal(input.QueueUrl, "https://sqs.ap-south-1.amazonaws.com/123/jobs");
  assert.deepEqual(JSON.parse(input.MessageBody), job);
});

test("an invalid job is rejected before anything is sent", async () => {
  const q = await import("./queue");
  await assert.rejects(q.enqueue({ ...job, sessionId: "nope" }, async () => {}));
  await assert.rejects(q.enqueue({ ...job, extra: "x" } as never, async () => {}));
  assert.equal(sent.length, 0);
});

test("JOBS_MODE=sqs without JOBS_QUEUE_URL fails env validation by name", () => {
  const base = {
    MONGODB_URI: "m",
    COGNITO_USER_POOL_ID: "p",
    COGNITO_CLIENT_ID: "c",
    COGNITO_CLIENT_SECRET: "s",
    JOBS_MODE: "sqs",
  };
  assert.throws(() => parseEnv(base), /JOBS_QUEUE_URL \(missing\)/);
  assert.equal(parseEnv({ ...base, JOBS_MODE: "inline" }).JOBS_MODE, "inline");
});
