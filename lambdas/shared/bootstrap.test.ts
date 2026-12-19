import assert from "node:assert/strict";
import test from "node:test";
import { loadSecrets } from "./bootstrap";

const reader = (secret: object) => ({ send: async () => ({ SecretString: JSON.stringify(secret) }) });

test("copies only allow-listed keys and never overwrites existing variables", async () => {
  const env: Record<string, string | undefined> = { APP_SECRET_ARN: "arn:x", GEMINI_MODEL: "from-env" };
  await loadSecrets(env, reader({ MONGODB_URI: "mongodb://x", GEMINI_MODEL: "from-secret", AWS_SECRET_ACCESS_KEY: "nope", BLANK: "" }));
  assert.equal(env.MONGODB_URI, "mongodb://x");
  assert.equal(env.GEMINI_MODEL, "from-env");
  assert.equal(env.AWS_SECRET_ACCESS_KEY, undefined);
});

test("does nothing without APP_SECRET_ARN", async () => {
  const env: Record<string, string | undefined> = {};
  await loadSecrets(env, { send: async () => { throw new Error("should not be called"); } });
  assert.deepEqual(env, {});
});
