import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { InterviewSession, Profile, Report } from "../src/models";
import { startTestDb, stopTestDb } from "../src/test/mongo";
import { seed } from "./seed";

before(startTestDb);
after(stopTestDb);

test("seed is safe to run twice", async () => {
  const a = await seed();
  const b = await seed();
  assert.deepEqual(a, b);
  assert.equal(await Profile.countDocuments({}), 1);
  assert.equal(await InterviewSession.countDocuments({}), 1);
  assert.equal(await Report.countDocuments({}), 1);
});
