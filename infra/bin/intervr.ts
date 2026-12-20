#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { AuthStack } from "../lib/auth-stack";
import { JobsStack } from "../lib/jobs-stack";
import { StorageStack } from "../lib/storage-stack";

const app = new cdk.App();

// Extra browser origins allowed to PUT to the bucket, e.g.
//   npx cdk deploy -c allowedOrigins=http://localhost:3000,https://app.example.com
const allowedOrigins = String(app.node.tryGetContext("allowedOrigins") ?? "http://localhost:3000")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const ctx = (key: string) => {
  const value = app.node.tryGetContext(key);
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
};

new StorageStack(app, "IntervrStorage", {
  env: { account: "656221741506", region: "ap-south-1" },
  allowedOrigins,
  terminationProtection: true,
  description: "InterVR private S3 bucket for resumes and recordings",
});

// The report pipeline. Optional context (all safe to omit for a first look):
//   -c sesFromEmail=you@example.com   verified sender for "report ready" emails (else emails go to the logs)
//   -c alarmEmail=you@example.com     where CloudWatch alarms are sent
//   -c appUrl=https://app.example.com link base used in emails
new JobsStack(app, "IntervrJobs", {
  env: { account: "656221741506", region: "ap-south-1" },
  sesFromEmail: ctx("sesFromEmail"),
  alarmEmail: ctx("alarmEmail"),
  appUrl: ctx("appUrl"),
  localDevUserName: "intervr-local-dev",
  terminationProtection: true,
  description: "InterVR asynchronous report pipeline: SQS, Step Functions, Lambda, SES, alarms",
});

// Sign-in (Amazon Cognito user pool, email + password, optionally "Continue with Google").
// Google is on when -c googleClientId=<id> is passed; its secret lives in Secrets Manager (intervr/google-oauth).
// Extra allowed redirect origins: -c appOrigins=https://a.example.com,https://b.example.com
const googleClientId = app.node.tryGetContext("googleClientId") as string | undefined;
const appOrigins = String(
  app.node.tryGetContext("appOrigins") ??
    "http://localhost:3000,https://intervr-ai-interview-platform.amplify.app,https://preview-pak7--intervr-ai-interview-platform.amplify.app",
)
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);
new AuthStack(app, "IntervrAuth", {
  google: googleClientId
    ? {
        clientId: googleClientId,
        secretName: "intervr/google-oauth",
        domainPrefix: "intervr-ai-auth",
        callbackUrls: appOrigins.map((o) => `${o}/api/v1/auth/google/callback`),
      }
    : undefined,
  env: { account: "656221741506", region: "ap-south-1" },
  terminationProtection: true,
  description: "InterVR sign-in: Amazon Cognito user pool and server app client",
});

cdk.Tags.of(app).add("project", "intervr");
