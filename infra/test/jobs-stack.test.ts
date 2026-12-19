import assert from "node:assert/strict";
import test from "node:test";
import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { JobsStack } from "../lib/jobs-stack";

function synth(props: ConstructorParameters<typeof JobsStack>[2] = {}) {
  // An empty bundling list skips esbuild: the tests check the template, not the code bundles.
  const app = new cdk.App({ context: { "aws:cdk:bundling-stacks": [] } });
  const stack = new JobsStack(app, "T", { env: { account: "123456789012", region: "ap-south-1" }, ...props });
  return Template.fromStack(stack);
}

const definition = (t: Template) => {
  const sm = Object.values(t.findResources("AWS::StepFunctions::StateMachine"))[0];
  const text = JSON.stringify(sm.Properties.DefinitionString);
  // DefinitionString is an Fn::Join; rebuild the JSON with placeholders for the Lambda ARNs.
  const parts = (sm.Properties.DefinitionString["Fn::Join"][1] as unknown[]).map((p) => (typeof p === "string" ? p : "ARN"));
  assert.ok(text.length > 0);
  return JSON.parse(parts.join("")) as { States: Record<string, any> };
};

test("jobs queue sends to a DLQ after 3 receives; both are encrypted and TLS-only", () => {
  const t = synth();
  t.hasResourceProperties("AWS::SQS::Queue", {
    RedrivePolicy: { maxReceiveCount: 3, deadLetterTargetArn: Match.anyValue() },
  });
  t.resourceCountIs("AWS::SQS::Queue", 2);
  t.hasResourceProperties("AWS::SQS::Queue", { SqsManagedSseEnabled: true });
  t.resourceCountIs("AWS::SQS::QueuePolicy", 2); // enforceSSL
});

test("Lambdas run Node 22 on arm64 with X-Ray tracing; the state machine is traced", () => {
  const t = synth();
  const fns = Object.values(t.findResources("AWS::Lambda::Function")).filter((f) => f.Properties.Handler);
  assert.equal(fns.length, 7);
  for (const f of fns) {
    assert.equal(f.Properties.Runtime, "nodejs22.x");
    assert.deepEqual(f.Properties.Architectures, ["arm64"]);
    assert.equal(f.Properties.TracingConfig.Mode, "Active");
    assert.equal(f.Properties.Environment.Variables.APP_RUNTIME, "worker");
  }
  t.hasResourceProperties("AWS::StepFunctions::StateMachine", { TracingConfiguration: { Enabled: true } });
});

test("each pipeline step retries 3 times with exponential backoff and fails into MarkReportFailed", () => {
  const { States } = definition(synth());
  for (const name of ["Aggregate", "TrustScore", "GenerateReportTask", "SaveReportTask"]) {
    const s = States[name];
    const retry = s.Retry.find((r: any) => r.ErrorEquals.includes("RetryableJobError"));
    assert.equal(retry.MaxAttempts, 3, name);
    assert.equal(retry.BackoffRate, 2, name);
    assert.equal(retry.JitterStrategy, "FULL", name);
    assert.equal(s.Catch[0].Next, "MarkReportFailedTask", name);
    assert.equal(s.Catch[0].ResultPath, "$.error", name);
  }
  assert.equal(States.MarkReportFailedTask.Next, "ReportFailed");
  assert.equal(States.ReportFailed.Type, "Fail");
});

test("a failing email never fails the report", () => {
  const { States } = definition(synth());
  assert.equal(States.SendEmail.Catch[0].Next, "ReportReady");
  assert.equal(States.AlreadyDone.Default, "TrustScore");
});

test("alarms: DLQ, failed executions and every Lambda's errors, all to one SNS topic", () => {
  const t = synth({ alarmEmail: "me@example.com" });
  t.hasResourceProperties("AWS::CloudWatch::Alarm", { MetricName: "ApproximateNumberOfMessagesVisible" });
  t.hasResourceProperties("AWS::CloudWatch::Alarm", { MetricName: "ExecutionsFailed" });
  t.resourceCountIs("AWS::CloudWatch::Alarm", 9); // DLQ + state machine + 7 Lambdas
  t.hasResourceProperties("AWS::SNS::Subscription", { Protocol: "email", Endpoint: "me@example.com" });
});

test("IAM is least privilege: no wildcard resources except where AWS requires them (X-Ray, log delivery), and only the email Lambda can send mail", () => {
  const t = synth({ sesFromEmail: "sender@example.com" });
  for (const policy of Object.values(t.findResources("AWS::IAM::Policy"))) {
    for (const st of policy.Properties.PolicyDocument.Statement as any[]) {
      const actions = ([] as string[]).concat(st.Action);
      const resources = ([] as unknown[]).concat(st.Resource);
      if (resources.includes("*")) {
        // X-Ray and CloudWatch Logs delivery (Step Functions logging) do not support resource-level permissions.
        assert.ok(
          actions.every((a) => a.startsWith("xray:") || /^logs:(.*LogDelivery|ListLogDeliveries|.*ResourcePolic(y|ies)|DescribeLogGroups)$/.test(a)),
          `wildcard resource only where AWS requires it, got ${actions}`,
        );
      }
    }
  }
  const sesStatements = Object.values(t.findResources("AWS::IAM::Policy")).flatMap((p) =>
    (p.Properties.PolicyDocument.Statement as any[]).filter((s) => JSON.stringify(s.Action).includes("ses:")),
  );
  assert.equal(sesStatements.length, 1);
  assert.deepEqual(sesStatements[0].Condition, { StringEquals: { "ses:FromAddress": "sender@example.com" } });
  t.resourceCountIs("AWS::SES::EmailIdentity", 1);
});

test("without a sender the stack still synths and emails go to the logs", () => {
  const t = synth();
  t.resourceCountIs("AWS::SES::EmailIdentity", 0);
  t.hasResourceProperties("AWS::Lambda::Function", {
    Environment: { Variables: Match.objectLike({ EMAIL_DRIVER: "console" }) },
  });
});

test("the secret is retained and holds no real values", () => {
  const t = synth();
  const secrets = Object.values(t.findResources("AWS::SecretsManager::Secret"));
  assert.equal(secrets.length, 1);
  assert.equal(secrets[0].DeletionPolicy, "Retain");
  assert.ok(!JSON.stringify(secrets[0]).includes("mongodb+srv"));
});
