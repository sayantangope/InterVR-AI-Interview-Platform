import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { InterviewSession, Profile, Report, Resume } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { mockRouteEnv } from "@/test/route-mocks";
import { createSession } from "../interview-session/repo";
import { upsertProfileFromClerk } from "../profile-resume/repo";

mockRouteEnv();

before(startTestDb);
beforeEach(clearTestDb);
after(stopTestDb);

test("deleteAllUserData removes only that user's documents and can run twice", async () => {
  await upsertProfileFromClerk("user_a", { email: "a@x.com" });
  await upsertProfileFromClerk("user_b", { email: "b@x.com" });
  await Resume.create({ userId: "user_a", storageKey: "resumes/user_a/x.pdf" });
  const sa = await createSession("user_a", {
    topic: "React", difficulty: "easy", duration: "15", tone: "friendly", interviewer: "male",
  });
  await createSession("user_b", {
    topic: "Node", difficulty: "easy", duration: "15", tone: "friendly", interviewer: "male",
  });
  await Report.create({
    sessionId: sa._id, userId: "user_a", overallScore: 80, recommendation: "Hire", summary: "ok",
  });

  const { deleteAllUserData } = await import("./service");
  await deleteAllUserData("user_a");
  await deleteAllUserData("user_a"); // idempotent

  assert.equal(await Profile.countDocuments({ userId: "user_a" }), 0);
  assert.equal(await Resume.countDocuments({ userId: "user_a" }), 0);
  assert.equal(await InterviewSession.countDocuments({ userId: "user_a" }), 0);
  assert.equal(await Report.countDocuments({ userId: "user_a" }), 0);
  assert.equal(await Profile.countDocuments({ userId: "user_b" }), 1);
  assert.equal(await InterviewSession.countDocuments({ userId: "user_b" }), 1);
});
