import * as path from "node:path";
import * as cdk from "aws-cdk-lib";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cwActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as iam from "aws-cdk-lib/aws-iam";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as nodejs from "aws-cdk-lib/aws-lambda-nodejs";
import { SqsEventSource } from "aws-cdk-lib/aws-lambda-event-sources";
import * as logs from "aws-cdk-lib/aws-logs";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import * as ses from "aws-cdk-lib/aws-ses";
import * as sns from "aws-cdk-lib/aws-sns";
import * as subs from "aws-cdk-lib/aws-sns-subscriptions";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import * as tasks from "aws-cdk-lib/aws-stepfunctions-tasks";
import type { Construct } from "constructs";

export interface JobsStackProps extends cdk.StackProps {
  /** Verified sender for the "report ready" email. Without it the Lambdas print emails to their logs instead. */
  sesFromEmail?: string;
  /** Receives alarm notifications (must confirm the SNS subscription). */
  alarmEmail?: string;
  /** Public URL of the web app, used in email links. */
  appUrl?: string;
  /** IAM user (from the storage stack) allowed to publish jobs when running the app locally with JOBS_MODE=sqs. */
  localDevUserName?: string;
}

const REPO_ROOT = path.join(__dirname, "..", "..");
const LAMBDAS = path.join(REPO_ROOT, "lambdas");

/** Errors worth retrying: our own retryable failures and the usual Lambda service hiccups. */
const RETRYABLE_ERRORS = [
  "RetryableJobError",
  "Lambda.ServiceException",
  "Lambda.AWSLambdaException",
  "Lambda.SdkClientException",
  "Lambda.TooManyRequestsException",
  "States.Timeout",
];

/**
 * The asynchronous report pipeline (PRD 3):
 *   SQS "interview.completed" -> starter Lambda -> Step Functions
 *   (Aggregate -> TrustScore -> GenerateReport -> SaveReport -> SendEmail)
 * with retries, a failure branch that sets the session to report_failed, a
 * dead-letter queue, alarms and X-Ray tracing.
 */
export class JobsStack extends cdk.Stack {
  public readonly queue: sqs.Queue;
  public readonly deadLetterQueue: sqs.Queue;
  public readonly stateMachine: sfn.StateMachine;
  public readonly secret: secretsmanager.Secret;

  constructor(scope: Construct, id: string, props: JobsStackProps = {}) {
    super(scope, id, props);

    // ── Secret: filled in by hand after the first deploy (never in code) ──
    this.secret = new secretsmanager.Secret(this, "AppSecret", {
      secretName: "intervr/app",
      description:
        "Configuration for the report Lambdas. Set it to a JSON object with MONGODB_URI, MONGODB_DB, GOOGLE_GEMINI_API_KEY (and optionally GEMINI_MODEL).",
      generateSecretString: {
        secretStringTemplate: JSON.stringify({ MONGODB_URI: "", MONGODB_DB: "", GOOGLE_GEMINI_API_KEY: "" }),
        generateStringKey: "placeholder", // ignored by the Lambdas; replaced when you put the real values
      },
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // ── Queue + dead-letter queue ──
    const starterTimeout = cdk.Duration.seconds(30);
    this.deadLetterQueue = new sqs.Queue(this, "JobsDLQ", {
      retentionPeriod: cdk.Duration.days(14),
      encryption: sqs.QueueEncryption.SQS_MANAGED,
      enforceSSL: true,
    });
    this.queue = new sqs.Queue(this, "JobsQueue", {
      visibilityTimeout: cdk.Duration.seconds(starterTimeout.toSeconds() * 6), // AWS advice: at least 6x the consumer timeout
      encryption: sqs.QueueEncryption.SQS_MANAGED,
      enforceSSL: true,
      deadLetterQueue: { queue: this.deadLetterQueue, maxReceiveCount: 3 },
    });

    // ── Lambdas ──
    const emailDriver = props.sesFromEmail ? "ses" : "console";
    const baseEnv: Record<string, string> = {
      APP_RUNTIME: "worker",
      APP_SECRET_ARN: this.secret.secretArn,
      MONGODB_MAX_POOL_SIZE: "2",
      NODE_OPTIONS: "--enable-source-maps",
      EMAIL_DRIVER: emailDriver,
      LOG_LEVEL: "info",
      ...(props.sesFromEmail ? { SES_FROM_EMAIL: props.sesFromEmail } : {}),
      ...(props.appUrl ? { NEXT_PUBLIC_APP_URL: props.appUrl } : {}),
    };

    const bundling: nodejs.BundlingOptions = {
      target: "node22",
      format: nodejs.OutputFormat.ESM,
      sourceMap: true,
      tsconfig: path.join(REPO_ROOT, "tsconfig.json"), // resolves the "@/" alias
      // AWS SDK v3 is provided by the Lambda runtime; the rest are optional MongoDB driver add-ons we do not use.
      externalModules: [
        "@aws-sdk/*",
        "kerberos",
        "snappy",
        "@mongodb-js/zstd",
        "mongodb-client-encryption",
        "aws4",
        "gcp-metadata",
        "socks",
      ],
      banner: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);",
      esbuildArgs: {
        // "server-only" resolves to its empty build under this condition.
        "--conditions": "react-server",
        // Shared code imports Next and Clerk only for web-only helpers; swap them for tiny shims.
        "--alias:next/server": path.join(LAMBDAS, "shared", "next-server-shim.ts"),
        "--alias:@clerk/nextjs/server": path.join(LAMBDAS, "shared", "clerk-server-shim.ts"),
      },
    };

    const fn = (
      name: string,
      entry: string,
      handler: string,
      opts: { timeout: cdk.Duration; env?: Record<string, string>; description: string },
    ) =>
      new nodejs.NodejsFunction(this, name, {
        description: opts.description,
        entry: path.join(LAMBDAS, entry),
        handler,
        runtime: lambda.Runtime.NODEJS_22_X,
        architecture: lambda.Architecture.ARM_64,
        memorySize: 512,
        timeout: opts.timeout,
        tracing: lambda.Tracing.ACTIVE,
        environment: { ...baseEnv, ...opts.env },
        projectRoot: REPO_ROOT,
        depsLockFilePath: path.join(REPO_ROOT, "pnpm-lock.yaml"),
        bundling,
        logGroup: new logs.LogGroup(this, `${name}Logs`, {
          retention: logs.RetentionDays.ONE_MONTH,
          removalPolicy: cdk.RemovalPolicy.DESTROY,
        }),
      });

    const step = (name: string, handler: string, timeout = cdk.Duration.seconds(30)) => {
      const f = fn(name, "report-steps.ts", handler, { timeout, description: `InterVR report step: ${handler}` });
      this.secret.grantRead(f); // the only secret this role can read
      return f;
    };
    const aggregateFn = step("AggregateScores", "aggregateScores");
    const trustFn = step("ComputeTrustScore", "computeTrustScore");
    const generateFn = step("GenerateReport", "generateReport", cdk.Duration.seconds(60)); // waits for the LLM
    const saveFn = step("SaveReport", "saveReport");
    const emailFn = step("SendReportEmail", "sendReportEmail");
    const failedFn = step("MarkReportFailed", "markReportFailed");

    if (props.sesFromEmail) {
      const sender = new ses.EmailIdentity(this, "Sender", { identity: ses.Identity.email(props.sesFromEmail) });
      emailFn.addToRolePolicy(
        new iam.PolicyStatement({
          sid: "SendFromTheVerifiedSenderOnly",
          actions: ["ses:SendEmail"],
          resources: [sender.emailIdentityArn],
          conditions: { StringEquals: { "ses:FromAddress": props.sesFromEmail } },
        }),
      );
    }

    // ── State machine ──
    const retry = { errors: RETRYABLE_ERRORS, maxAttempts: 3, interval: cdk.Duration.seconds(2), backoffRate: 2, jitterStrategy: sfn.JitterType.FULL };
    const invoke = (id: string, f: lambda.IFunction, seconds = 45) =>
      new tasks.LambdaInvoke(this, id, {
        lambdaFunction: f,
        payloadResponseOnly: true, // the Lambda's return value becomes the next state: ids and numbers only
        taskTimeout: sfn.Timeout.duration(cdk.Duration.seconds(seconds)), // States.Timeout is retried
      });

    const markFailed = invoke("MarkReportFailedTask", failedFn);
    markFailed.addRetry(retry);
    const failed = new sfn.Fail(this, "ReportFailed", { error: "ReportFailed", cause: "A report step failed; the session is report_failed." });
    markFailed.next(failed);

    const guarded = (t: tasks.LambdaInvoke) => {
      t.addRetry(retry);
      t.addCatch(markFailed, { resultPath: "$.error" });
      return t;
    };

    const aggregate = guarded(invoke("Aggregate", aggregateFn));
    const trust = guarded(invoke("TrustScore", trustFn));
    const generate = guarded(invoke("GenerateReportTask", generateFn, 90));
    const save = guarded(invoke("SaveReportTask", saveFn));
    const succeed = new sfn.Succeed(this, "ReportReady");
    // The report is saved by now: a failing email must never mark the session failed.
    const email = invoke("SendEmail", emailFn);
    email.addRetry(retry);
    email.addCatch(succeed, { resultPath: "$.emailError" });

    const definition = aggregate.next(
      new sfn.Choice(this, "AlreadyDone")
        .when(sfn.Condition.booleanEquals("$.done", true), succeed)
        .otherwise(trust.next(generate).next(save).next(email.next(succeed))),
    );

    const stateMachineLogs = new logs.LogGroup(this, "StateMachineLogs", {
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });
    this.stateMachine = new sfn.StateMachine(this, "ReportPipeline", {
      stateMachineType: sfn.StateMachineType.STANDARD,
      definitionBody: sfn.DefinitionBody.fromChainable(definition),
      timeout: cdk.Duration.minutes(10),
      tracingEnabled: true,
      logs: { destination: stateMachineLogs, level: sfn.LogLevel.ERROR, includeExecutionData: false },
    });

    // ── SQS -> Step Functions ──
    const starter = fn("StartReport", "start-report.ts", "handler", {
      timeout: starterTimeout,
      env: { STATE_MACHINE_ARN: this.stateMachine.stateMachineArn },
      description: "Starts one report pipeline execution per SQS message",
    });
    this.stateMachine.grantStartExecution(starter);
    starter.addEventSource(new SqsEventSource(this.queue, { batchSize: 5, reportBatchItemFailures: true }));

    // Local development with JOBS_MODE=sqs publishes with the dev user's credentials.
    if (props.localDevUserName) {
      this.queue.grantSendMessages(iam.User.fromUserName(this, "LocalDevUser", props.localDevUserName));
    }

    // ── Alarms ──
    const topic = new sns.Topic(this, "AlarmTopic", { topicName: "intervr-jobs-alarms", enforceSSL: true });
    if (props.alarmEmail) topic.addSubscription(new subs.EmailSubscription(props.alarmEmail));
    const alarm = (alarmId: string, metric: cloudwatch.IMetric, description: string) => {
      const a = new cloudwatch.Alarm(this, alarmId, {
        metric,
        threshold: 1,
        evaluationPeriods: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
        alarmDescription: description,
      });
      a.addAlarmAction(new cwActions.SnsAction(topic));
      return a;
    };
    alarm(
      "DlqNotEmpty",
      this.deadLetterQueue.metricApproximateNumberOfMessagesVisible({ period: cdk.Duration.minutes(1) }),
      "A report job failed three times and is in the dead-letter queue.",
    );
    alarm(
      "PipelineFailed",
      this.stateMachine.metricFailed({ period: cdk.Duration.minutes(5) }),
      "A report pipeline execution failed.",
    );
    for (const [alarmId, f] of Object.entries({
      StarterErrors: starter,
      AggregateErrors: aggregateFn,
      TrustErrors: trustFn,
      GenerateErrors: generateFn,
      SaveErrors: saveFn,
      EmailErrors: emailFn,
      MarkFailedErrors: failedFn,
    })) {
      alarm(alarmId, f.metricErrors({ period: cdk.Duration.minutes(5) }), `Lambda errors in ${alarmId.replace("Errors", "")}.`);
    }

    new cdk.CfnOutput(this, "JobsQueueUrl", { value: this.queue.queueUrl, description: "JOBS_QUEUE_URL" });
    new cdk.CfnOutput(this, "JobsQueueArn", { value: this.queue.queueArn, description: "Give the web app's role sqs:SendMessage on this" });
    new cdk.CfnOutput(this, "StateMachineArn", { value: this.stateMachine.stateMachineArn });
    new cdk.CfnOutput(this, "AppSecretArn", { value: this.secret.secretArn });
    new cdk.CfnOutput(this, "AlarmTopicArn", { value: topic.topicArn });
  }
}
