import { trusted, type Types } from "mongoose";
import { Report, type ReportDoc } from "@/models";
import { assertUserId, isDuplicateKeyError, toObjectId } from "@/lib/ids";

export type NewReport = Omit<ReportDoc, "sessionId" | "userId">;

/**
 * Idempotent: the first call creates the report, later calls return the
 * existing one unchanged (unique index on sessionId, P7). Two upserts racing
 * on a missing document can make the loser hit E11000; it then returns the
 * winner's report instead of failing.
 */
export async function createReportOnce(userId: string, sessionId: string, data: NewReport) {
  try {
    return await Report.findOneAndUpdate(
      { sessionId: toObjectId(sessionId), userId: assertUserId(userId) },
      { $setOnInsert: { ...data, sessionId: toObjectId(sessionId), userId } },
      { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true },
    ).lean();
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    const existing = await getReportBySession(userId, sessionId);
    if (!existing) throw error;
    return existing;
  }
}

export function getReport(userId: string, reportId: string) {
  return Report.findOne({ _id: toObjectId(reportId), userId: assertUserId(userId) }).lean();
}

export function getReportBySession(userId: string, sessionId: string) {
  return Report.findOne({
    sessionId: toObjectId(sessionId),
    userId: assertUserId(userId),
  }).lean();
}

export function listReports(userId: string, limit = 50) {
  return Report.find({ userId: assertUserId(userId) }).sort({ createdAt: -1 }).limit(limit).lean();
}

/** Reports for a set of the user's sessions (dashboard list), one query. */
export function listReportsForSessions(userId: string, sessionIds: Types.ObjectId[]) {
  return Report.find({
    userId: assertUserId(userId),
    sessionId: trusted({ $in: sessionIds }),
  }).lean();
}

/** Removes every report a user owns (account deletion). */
export function deleteAllForUser(userId: string) {
  return Report.deleteMany({ userId: assertUserId(userId) });
}

/** Claims the right to email this report: true for exactly one caller. */
export async function claimEmail(userId: string, reportId: string): Promise<boolean> {
  const res = await Report.updateOne(
    { _id: toObjectId(reportId), userId: assertUserId(userId), emailedAt: null },
    { $set: { emailedAt: new Date() } },
  );
  return res.modifiedCount === 1;
}

export async function releaseEmailClaim(userId: string, reportId: string): Promise<void> {
  await Report.updateOne(
    { _id: toObjectId(reportId), userId: assertUserId(userId) },
    { $unset: { emailedAt: "" } },
  );
}

/** Every report a user owns, oldest first (data export). */
export function findAllForUser(userId: string) {
  return Report.find({ userId: assertUserId(userId) }).sort({ createdAt: 1 }).lean();
}
