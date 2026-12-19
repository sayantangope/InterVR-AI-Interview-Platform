import assert from "node:assert/strict";
import { test } from "node:test";
import { EnvError, parseEnv } from "./env.core";

const base = {
  MONGODB_URI: "mongodb://secret-user:secret-pass@host/db",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_x",
  CLERK_SECRET_KEY: "sk_test_x",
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
