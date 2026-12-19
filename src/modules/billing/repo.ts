import { trusted } from "mongoose";
import { assertUserId, toObjectId } from "@/lib/ids";
import { UsageLedger, type UsageLedgerDoc } from "@/models";

export type UsageInput = Pick<UsageLedgerDoc, "kind" | "provider" | "units" | "costUsd"> &
  Partial<Pick<UsageLedgerDoc, "operation" | "model" | "unit" | "inputTokens" | "outputTokens" | "latencyMs">> & {
    sessionId?: string;
  };

export async function insertUsage(userId: string, input: UsageInput): Promise<string> {
  const { sessionId, ...rest } = input;
  const row = await UsageLedger.create({
    ...rest,
    userId: assertUserId(userId),
    ...(sessionId ? { sessionId: toObjectId(sessionId) } : {}),
  });
  return String(row._id);
}

/** Interviews the user started on or after `since`. */
export function countInterviewsSince(userId: string, since: Date): Promise<number> {
  return UsageLedger.countDocuments({
    userId: assertUserId(userId),
    kind: "interview",
    createdAt: trusted({ $gte: since }),
  });
}

export async function deleteUsage(userId: string, id: string): Promise<void> {
  await UsageLedger.deleteOne({ _id: toObjectId(id), userId: assertUserId(userId) });
}

/** Every ledger row a user owns, oldest first (data export). */
export function findAllUsage(userId: string) {
  return UsageLedger.find({ userId: assertUserId(userId) }).sort({ createdAt: 1 }).lean();
}
