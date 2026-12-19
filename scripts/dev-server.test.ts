import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveDevEnv } from "./lib/dev-server.mjs";

const aws = {
  STORAGE_DRIVER: "s3",
  S3_BUCKET: "bucket-x",
  AWS_REGION: "ap-south-1",
  AWS_PROFILE: "intervr-app",
  AWS_ACCESS_KEY_ID: "AKIAMOCK",
  AWS_SECRET_ACCESS_KEY: "secret",
};

test("aws mode: file values are passed on and static keys are blanked when a profile is set", () => {
  const r = resolveDevEnv("aws", aws);
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.overrides.S3_BUCKET, "bucket-x");
  assert.equal(r.overrides.AWS_PROFILE, "intervr-app");
  assert.equal(r.overrides.AWS_ACCESS_KEY_ID, "");
  assert.equal(r.overrides.AWS_SECRET_ACCESS_KEY, "");
  assert.equal(r.overrides.AWS_SESSION_TOKEN, "");
});

test("aws mode: refuses a file that is not set up for S3", () => {
  assert.equal(resolveDevEnv("aws", { ...aws, STORAGE_DRIVER: "local" }).problems.length, 1);
  assert.equal(resolveDevEnv("aws", { ...aws, S3_BUCKET: "" }).problems.length, 1);
  assert.equal(resolveDevEnv("aws", { ...aws, AWS_REGION: "" }).problems.length, 1);
  assert.equal(resolveDevEnv("aws", {}).problems.length, 3);
});

test("aws mode: without a profile the keys are left alone and a warning is shown", () => {
  const { AWS_PROFILE: _unused, ...noProfile } = aws;
  void _unused;
  const r = resolveDevEnv("aws", noProfile);
  assert.equal(r.overrides.AWS_ACCESS_KEY_ID, "AKIAMOCK");
  assert.equal(r.warnings.length, 1);
});

test("aws mode: warns when the port is not the one the bucket's CORS allows", () => {
  assert.equal(resolveDevEnv("aws", aws, "3001").warnings.length, 1);
});

test("local mode: needs STORAGE_DRIVER=local and never touches AWS settings", () => {
  const ok = resolveDevEnv("local", { STORAGE_DRIVER: "local", LOCAL_UPLOAD_DIR: "./.uploads" });
  assert.deepEqual(ok.problems, []);
  assert.deepEqual(ok.overrides, { STORAGE_DRIVER: "local", LOCAL_UPLOAD_DIR: "./.uploads" });
  assert.equal(resolveDevEnv("local", { STORAGE_DRIVER: "s3" }).problems.length, 1);
  assert.equal(resolveDevEnv("local", {}).problems.length, 1);
});
