import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Consent } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";
import { CONSENT_VERSIONS } from "./schemas";

mockRouteEnv(); // stubs server-only and connectDb's env
before(startTestDb);
beforeEach(clearTestDb);
after(stopTestDb);

const svc = () => import("./service");

test("a new user has accepted nothing", async () => {
  const { getConsentStatus } = await svc();
  const status = await getConsentStatus("user_a");
  assert.deepEqual(status.camera_mic, { version: null, acceptedAt: null, current: false });
  assert.equal(status.terms.current, false);
});

test("recording stores the server's version and a timestamp, and is idempotent", async () => {
  const { recordConsent, hasCurrentConsent } = await svc();
  const first = await recordConsent("user_a", "camera_mic");
  assert.equal(first.version, CONSENT_VERSIONS.camera_mic);
  assert.equal(first.current, true);
  assert.ok(first.acceptedAt && !Number.isNaN(Date.parse(first.acceptedAt)));

  const again = await recordConsent("user_a", "camera_mic");
  assert.equal(again.acceptedAt, first.acceptedAt);
  assert.equal(await Consent.countDocuments({ userId: "user_a", kind: "camera_mic" }), 1);
  assert.equal(await hasCurrentConsent("user_a", "camera_mic"), true);
  assert.equal(await hasCurrentConsent("user_a", "terms"), false); // kinds are independent
});

test("an older accepted version is not current, and accepting again adds a new row", async () => {
  const { getConsentStatus, recordConsent } = await svc();
  await Consent.create({ userId: "user_a", kind: "terms", version: "2020-old", acceptedAt: new Date("2020-01-01") });
  assert.equal((await getConsentStatus("user_a")).terms.current, false);
  assert.equal((await getConsentStatus("user_a")).terms.version, "2020-old");

  await recordConsent("user_a", "terms");
  assert.equal((await getConsentStatus("user_a")).terms.current, true);
  assert.equal(await Consent.countDocuments({ userId: "user_a", kind: "terms" }), 2);
});

test("consents are per user and deleted with the account data", async () => {
  const { recordConsent, hasCurrentConsent, deleteUserData } = await svc();
  await recordConsent("user_a", "terms");
  assert.equal(await hasCurrentConsent("user_b", "terms"), false);
  await recordConsent("user_b", "terms");
  await deleteUserData("user_a");
  assert.equal(await Consent.countDocuments({ userId: "user_a" }), 0);
  assert.equal(await Consent.countDocuments({ userId: "user_b" }), 1);
});

test("the requirement helpers throw the right errors", async () => {
  const { requireCameraMicConsent, requireTermsConsent, recordConsent } = await svc();
  await assert.rejects(requireCameraMicConsent("user_a"), { status: 403, code: "consent_required" });
  await assert.rejects(requireTermsConsent("user_a"), { status: 409, code: "terms_required" });
  await recordConsent("user_a", "camera_mic");
  await recordConsent("user_a", "terms");
  await requireCameraMicConsent("user_a");
  await requireTermsConsent("user_a");
});
