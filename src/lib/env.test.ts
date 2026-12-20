import assert from "node:assert/strict";
import { test } from "node:test";
import { EnvError, parseEnv } from "./env.core";

const base = {
  MONGODB_URI: "mongodb://secret-user:secret-pass@host/db",
  COGNITO_USER_POOL_ID: "ap-south-1_test",
  COGNITO_CLIENT_ID: "client-id",
  COGNITO_CLIENT_SECRET: "client-secret",
};

test("defaults apply when optional variables are absent or blank", () => {
  const env = parseEnv({ ...base, STORAGE_DRIVER: "", LLM_FALLBACK_PROVIDERS: "", MONGODB_DB: "  " });
  assert.equal(env.STORAGE_DRIVER, "local");
  assert.equal(env.LOCAL_UPLOAD_DIR, ".local-uploads");
  assert.equal(env.AWS_REGION, "ap-south-1");
  assert.equal(env.LLM_PROVIDER, "gemini");
  assert.deepEqual(env.LLM_FALLBACK_PROVIDERS, []);
  assert.equal(env.MONGODB_DB, undefined);
  assert.equal(env.LOG_LEVEL, "info");
});

test("LLM_FALLBACK_PROVIDERS is split on commas and trimmed", () => {
  assert.deepEqual(parseEnv({ ...base, LLM_FALLBACK_PROVIDERS: "gemini, bedrock,," }).LLM_FALLBACK_PROVIDERS, [
    "gemini",
    "bedrock",
  ]);
});

test("a missing required variable is named in the error", () => {
  assert.throws(
    () => parseEnv({ ...base, MONGODB_URI: undefined }),
    (err) => err instanceof EnvError && err.variables.includes("MONGODB_URI (missing)"),
  );
});

test("errors never contain variable values", () => {
  try {
    parseEnv({ ...base, STORAGE_DRIVER: "ftp-secret-value", LOG_LEVEL: "loud-secret-value" });
    assert.fail("should have thrown");
  } catch (err) {
    assert.ok(err instanceof EnvError);
    assert.ok(err.message.includes("STORAGE_DRIVER (invalid)"));
    for (const secret of ["secret-user", "secret-pass", "ftp-secret-value", "loud-secret-value"]) {
      assert.ok(!err.message.includes(secret), `leaked ${secret}`);
    }
  }
});

test("STORAGE_DRIVER=s3 requires S3_BUCKET", () => {
  assert.throws(() => parseEnv({ ...base, STORAGE_DRIVER: "s3" }), /S3_BUCKET/);
  assert.equal(parseEnv({ ...base, STORAGE_DRIVER: "s3", S3_BUCKET: "b" }).S3_BUCKET, "b");
});

test("RATE_LIMIT_ENABLED defaults to off and QUOTA_ENABLED to on", () => {
  const env = parseEnv(base);
  assert.equal(env.RATE_LIMIT_ENABLED, false);
  assert.equal(env.QUOTA_ENABLED, true);
  assert.equal(parseEnv({ ...base, RATE_LIMIT_ENABLED: "", QUOTA_ENABLED: " " }).QUOTA_ENABLED, true);
});

test("flags accept true/false/1/0 in any case and reject anything else", () => {
  const upstash = { UPSTASH_REDIS_REST_URL: "https://x.upstash.io", UPSTASH_REDIS_REST_TOKEN: "t" };
  assert.equal(parseEnv({ ...base, ...upstash, RATE_LIMIT_ENABLED: "TRUE" }).RATE_LIMIT_ENABLED, true);
  assert.equal(parseEnv({ ...base, QUOTA_ENABLED: "0" }).QUOTA_ENABLED, false);
  assert.throws(() => parseEnv({ ...base, QUOTA_ENABLED: "maybe" }), /QUOTA_ENABLED \(invalid\)/);
});

test("RATE_LIMIT_ENABLED=true requires both Upstash variables", () => {
  assert.throws(() => parseEnv({ ...base, RATE_LIMIT_ENABLED: "true" }), /UPSTASH_REDIS_REST_URL.*UPSTASH_REDIS_REST_TOKEN/);
  assert.throws(
    () => parseEnv({ ...base, RATE_LIMIT_ENABLED: "true", UPSTASH_REDIS_REST_URL: "https://x.upstash.io" }),
    /UPSTASH_REDIS_REST_TOKEN/,
  );
});

test("worker runtime does not need Cognito settings; the web app does", () => {
  const worker = { MONGODB_URI: base.MONGODB_URI, APP_RUNTIME: "worker" };
  assert.equal(parseEnv(worker).APP_RUNTIME, "worker");
  assert.throws(
    () => parseEnv({ MONGODB_URI: base.MONGODB_URI }),
    (err) => err instanceof EnvError && err.variables.includes("COGNITO_CLIENT_SECRET (missing)"),
  );
});

test("EMAIL_DRIVER defaults to console and ses needs SES_FROM_EMAIL", () => {
  assert.equal(parseEnv(base).EMAIL_DRIVER, "console");
  assert.throws(
    () => parseEnv({ ...base, EMAIL_DRIVER: "ses" }),
    (err) => err instanceof EnvError && err.variables.includes("SES_FROM_EMAIL (missing)"),
  );
  assert.equal(parseEnv({ ...base, EMAIL_DRIVER: "ses", SES_FROM_EMAIL: "a@b.co" }).SES_FROM_EMAIL, "a@b.co");
});
