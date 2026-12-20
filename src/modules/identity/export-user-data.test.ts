import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";

import { Consent, IntegrityEvent, Profile, Report, Resume, UsageLedger } from "@/models";
import { grantConsent, seedSession } from "@/test/fixtures";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";

mockRouteEnv();
before(startTestDb);
beforeEach(clearTestDb);
after(stopTestDb);

const KEY_A = "resumes/user_a/11111111-1111-1111-1111-111111111111.pdf";
const KEY_B = "resumes/user_b/22222222-2222-2222-2222-222222222222.pdf";

async function seedUser(userId: string, tag: string, storageKey: string) {
  await Profile.create({ userId, email: `${tag}@example.com`, fullName: `Name ${tag}`, techStack: "React", onboardingCompleted: true });
  await Resume.create({ userId, storageKey, status: "ready", parsed: { skills: [`skill-${tag}`], summary: `summary-${tag}` } });
  const session = await seedSession(userId, { status: "completed", questions: 1 });
  session.questions[0].attempts.push({
    attempt: 1, transcript: `answer-${tag}`, idempotencyKey: `idem-${tag}`, audioKey: `audio-${tag}`, durationMs: 5000,
    grading: { accuracy: 8, depth: 7, communication: 8, overall: 8, feedback: `feedback-${tag}` },
  } as never);
  session.reportDraft = { overallScore: 80, recommendation: "Hire", summary: `draft-${tag}` } as never;
  await session.save();
  await Report.create({ sessionId: session._id, userId, overallScore: 80, recommendation: "Hire", summary: `report-${tag}`, trustScore: 90 });
  await IntegrityEvent.create({ sessionId: session._id, userId, type: "tab_hidden", payload: { note: `event-${tag}` } });
  await UsageLedger.create({ userId, kind: "llm", provider: "gemini", units: 100, costUsd: 0.001, operation: "grade", model: "gemini-x" });
  await grantConsent([userId]);
}

const exportFor = async (userId: string, account: unknown = null) => {
  const { exportAllUserData } = await import("./export-user-data");
  return exportAllUserData(userId, { getAccount: async () => account as never });
};

test("the export holds the user's own data from every collection", async () => {
  await seedUser("user_a", "a", KEY_A);
  const data = await exportFor("user_a", { email: "a@example.com", name: "A", username: null, createdAt: null });

  assert.equal(data.format, "intervr-export-v1");
  assert.equal(data.account?.email, "a@example.com");
  assert.equal(data.profile?.fullName, "Name a");
  assert.equal(data.resumes.length, 1);
  assert.equal(data.resumes[0].parsed?.summary, "summary-a");
  assert.equal(data.interviews.length, 1);
  assert.equal(data.interviews[0].questions[0].attempts[0].answer, "answer-a");
  assert.equal(data.interviews[0].questions[0].attempts[0].grading?.feedback, "feedback-a");
  assert.equal(data.reports[0].summary, "report-a");
  assert.equal(data.integrityEvents[0].type, "tab_hidden");
  assert.deepEqual(data.consents.map((c) => c.kind).sort(), ["camera_mic", "terms"]);
  assert.equal(data.usage[0].operation, "grade");
});

test("another user's data never appears", async () => {
  await seedUser("user_a", "a", KEY_A);
  await seedUser("user_b", "b", KEY_B);
  const text = JSON.stringify(await exportFor("user_a"));
  assert.ok(text.includes("answer-a"));
  assert.ok(!/-b\b|user_b|b@example/.test(text), "found user_b data in user_a's export");
  assert.equal(await Consent.countDocuments({ userId: "user_b" }), 2); // the data is there, just not exported
});

test("internal fields are left out: storage keys, hidden answer outline, idempotency keys, audio keys, report draft", async () => {
  await seedUser("user_a", "a", KEY_A);
  const text = JSON.stringify(await exportFor("user_a"));
  for (const secret of [KEY_A, "storageKey", "SECRET-OUTLINE", "expectedOutline", "idem-a", "audio-a", "draft-a", "reportDraft", "_id", "userId"]) {
    assert.ok(!text.includes(secret), `export leaked ${secret}`);
  }
});

test("a user with no data gets an empty but well-formed export", async () => {
  const data = await exportFor("user_new");
  assert.equal(data.profile, null);
  assert.deepEqual([data.resumes, data.interviews, data.reports, data.integrityEvents, data.consents, data.usage], [[], [], [], [], [], []]);
});

test("a failing sign-in provider does not fail the export", async () => {
  const { exportAllUserData } = await import("./export-user-data");
  const data = await exportAllUserData("user_a", { getAccount: async () => { throw new Error("provider down"); } });
  assert.equal(data.account, null);
});

