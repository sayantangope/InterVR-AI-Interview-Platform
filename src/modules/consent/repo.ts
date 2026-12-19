import { Consent } from "@/models";
import { assertUserId } from "@/lib/ids";
import type { ConsentKind } from "./schemas";

export interface ConsentRecord {
  kind: ConsentKind;
  version: string;
  acceptedAt: Date;
}

/** The user's newest acceptance of one kind (any version), or null. */
export async function findLatestConsent(userId: string, kind: ConsentKind): Promise<ConsentRecord | null> {
  const doc = await Consent.findOne({ userId: assertUserId(userId), kind }).sort({ acceptedAt: -1 }).lean();
  return doc ? { kind: doc.kind as ConsentKind, version: doc.version, acceptedAt: doc.acceptedAt } : null;
}

export async function insertConsent(userId: string, kind: ConsentKind, version: string): Promise<ConsentRecord> {
  const doc = await Consent.create({ userId: assertUserId(userId), kind, version, acceptedAt: new Date() });
  return { kind, version: doc.version, acceptedAt: doc.acceptedAt };
}

/** Every acceptance the user ever recorded, oldest first (data export). */
export async function listConsents(userId: string): Promise<ConsentRecord[]> {
  const docs = await Consent.find({ userId: assertUserId(userId) }).sort({ acceptedAt: 1 }).lean();
  return docs.map((d) => ({ kind: d.kind as ConsentKind, version: d.version, acceptedAt: d.acceptedAt }));
}

export function deleteConsents(userId: string) {
  return Consent.deleteMany({ userId: assertUserId(userId) });
}
