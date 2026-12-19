import assert from "node:assert/strict";
import { after, before, beforeEach, mock, test } from "node:test";
import { Types } from "mongoose";
import { Report } from "@/models";
import { clearTestDb, startTestDb, stopTestDb } from "@/test/mongo";
import { createReportOnce, getReport } from "./repo";
import { isDuplicateKeyError } from "@/lib/ids";

const data = {
  overallScore: 80,
  recommendation: "Hire" as const,
  summary: "ok",
  strengths: ["a"],
  areasToImprove: ["b"],
};

before(startTestDb);
beforeEach(clearTestDb);
after(stopTestDb);

test("one report per session even under concurrent calls (P7)", async () => {
  const sessionId = String(new Types.ObjectId());
  const results = await Promise.allSettled([
    createReportOnce("u1", sessionId, data as never),
    createReportOnce("u1", sessionId, { ...data, overallScore: 10 } as never),
  ]);
  assert.ok(results.some((r) => r.status === "fulfilled"));
  assert.equal(await Report.countDocuments({}), 1);
});

test("second call returns the first report unchanged", async () => {
  const sessionId = String(new Types.ObjectId());
  const first = await createReportOnce("u1", sessionId, data as never);
  const second = await createReportOnce("u1", sessionId, { ...data, overallScore: 10 } as never);
  assert.equal(String(first!._id), String(second!._id));
  assert.equal(second!.overallScore, 80);
});

test("overallScore is limited to 0-100 (P20)", async () => {
  const sessionId = String(new Types.ObjectId());
  await assert.rejects(() => createReportOnce("u1", sessionId, { ...data, overallScore: 140 } as never));
});

test("reports are only readable by their owner", async () => {
  const sessionId = String(new Types.ObjectId());
  const r = await createReportOnce("u1", sessionId, data as never);
  assert.equal(await getReport("u2", String(r!._id)), null);
  assert.ok(await getReport("u1", String(r!._id)));
});

test("another owner's report is never returned for a duplicate sessionId (P7)", async () => {
  const sessionId = new Types.ObjectId();
  await Report.collection.insertOne({ sessionId, userId: "u2", ...data });
  await assert.rejects(() => createReportOnce("u1", String(sessionId), data as never), isDuplicateKeyError);
  assert.equal(await Report.countDocuments({}), 1);
});

test("losing the upsert race (E11000) returns the winner's report instead of failing (P7)", async () => {
  const sessionId = String(new Types.ObjectId());
  // The competing request saves its report, then ours hits the unique index.
  mock.method(Report, "findOneAndUpdate", (() => {
    mock.restoreAll();
    return {
      lean: async () => {
        await Report.create({ sessionId, userId: "u1", ...data });
        throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
      },
    };
  }) as never);
  const again = await createReportOnce("u1", sessionId, { ...data, overallScore: 5 } as never);
  assert.equal(again!.overallScore, 80);
  assert.equal(await Report.countDocuments({}), 1);
});
