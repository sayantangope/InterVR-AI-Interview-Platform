#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { StorageStack } from "../lib/storage-stack";

const app = new cdk.App();

// Extra browser origins allowed to PUT to the bucket, e.g.
//   npx cdk deploy -c allowedOrigins=http://localhost:3000,https://app.example.com
const allowedOrigins = String(app.node.tryGetContext("allowedOrigins") ?? "http://localhost:3000")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

new StorageStack(app, "IntervrStorage", {
  env: { account: "656221741506", region: "ap-south-1" },
  allowedOrigins,
  terminationProtection: true,
  description: "InterVR private S3 bucket for resumes and recordings",
});

cdk.Tags.of(app).add("project", "intervr");
