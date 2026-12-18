import { Report, type ReportDoc } from "@/models";
import { assertUserId, toObjectId } from "../ids";

export type NewReport = Omit<ReportDoc, "sessionId" | "userId">;

/**
 * Idempotent: the first call creates the report, later calls return the
 * existing one unchanged (unique index on sessionId, P7).
 */
export function createReportOnce(userId: string, sessionId: string, data: NewReport) {
  return Report.findOneAndUpdate(
    { sessionId: toObjectId(sessionId), userId: assertUserId(userId) },
    { $setOnInsert: { ...data, sessionId: toObjectId(sessionId), userId } },
    { upsert: true, returnDocument: "after", runValidators: true, setDefaultsOnInsert: true },
  ).lean();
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
