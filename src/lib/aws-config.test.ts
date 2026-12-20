import assert from "node:assert/strict";
import { test } from "node:test";
import { awsClientConfig } from "./aws-config";
import { EnvError, parseEnv } from "./env.core";

test("without app keys only the region is set, so the role or profile is used", () => {
  assert.deepEqual(awsClientConfig({ AWS_REGION: "ap-south-1" }), { region: "ap-south-1" });
});

test("APP_AWS_REGION wins over AWS_REGION", () => {
  assert.equal(awsClientConfig({ AWS_REGION: "us-east-1", APP_AWS_REGION: "ap-south-1" }).region, "ap-south-1");
});

test("app keys become explicit credentials", () => {
  const cfg = awsClientConfig({ AWS_REGION: "ap-south-1", APP_AWS_ACCESS_KEY_ID: "AKIAX", APP_AWS_SECRET_ACCESS_KEY: "s3cret" });
  assert.deepEqual(cfg.credentials, { accessKeyId: "AKIAX", secretAccessKey: "s3cret" });
});

const base = { MONGODB_URI: "mongodb://h/db", COGNITO_USER_POOL_ID: "p", COGNITO_CLIENT_ID: "c", COGNITO_CLIENT_SECRET: "s" };

test("env: the two app key variables are set together or not at all", () => {
  assert.throws(() => parseEnv({ ...base, APP_AWS_ACCESS_KEY_ID: "AKIAX" }), EnvError);
  assert.throws(() => parseEnv({ ...base, APP_AWS_SECRET_ACCESS_KEY: "x" }), EnvError);
  const env = parseEnv({ ...base, APP_AWS_ACCESS_KEY_ID: "AKIAX", APP_AWS_SECRET_ACCESS_KEY: "x" });
  assert.equal(env.APP_AWS_ACCESS_KEY_ID, "AKIAX");
});

test("env: a failing key check never prints the secret", () => {
  try {
    parseEnv({ ...base, APP_AWS_ACCESS_KEY_ID: "AKIAX" });
    assert.fail("should throw");
  } catch (err) {
    assert.ok(err instanceof EnvError);
    assert.ok(!String(err.message).includes("AKIAX"));
  }
});
