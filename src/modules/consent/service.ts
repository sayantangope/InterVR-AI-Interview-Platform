import "server-only";
import { connectDb } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { deleteConsents, findLatestConsent, insertConsent, listConsents, type ConsentRecord } from "./repo";
import { CONSENT_KINDS, CONSENT_VERSIONS, type ConsentKind } from "./schemas";

export type ConsentStatus = {
  /** Version the user last accepted, or null if never. */
  version: string | null;
  acceptedAt: string | null;
  /** True when that is the version we currently ask for. */
  current: boolean;
};

const toStatus = (kind: ConsentKind, record: ConsentRecord | null): ConsentStatus => ({
  version: record?.version ?? null,
  acceptedAt: record?.acceptedAt.toISOString() ?? null,
  current: record?.version === CONSENT_VERSIONS[kind],
});

/** Where the user stands on every consent kind, for the consent screen and onboarding. */
export async function getConsentStatus(userId: string): Promise<Record<ConsentKind, ConsentStatus>> {
  await connectDb();
  const entries = await Promise.all(
    CONSENT_KINDS.map(async (kind) => [kind, toStatus(kind, await findLatestConsent(userId, kind))] as const),
  );
  return Object.fromEntries(entries) as Record<ConsentKind, ConsentStatus>;
}

export async function hasCurrentConsent(userId: string, kind: ConsentKind): Promise<boolean> {
  await connectDb();
  return (await findLatestConsent(userId, kind))?.version === CONSENT_VERSIONS[kind];
}

/**
 * Records that the user accepted the current text. Safe to repeat: a second
 * call (double click, retry) keeps the first record instead of adding a row.
 */
export async function recordConsent(userId: string, kind: ConsentKind): Promise<ConsentStatus> {
  await connectDb();
  const latest = await findLatestConsent(userId, kind);
  if (latest?.version === CONSENT_VERSIONS[kind]) return toStatus(kind, latest);
  return toStatus(kind, await insertConsent(userId, kind, CONSENT_VERSIONS[kind]));
}

/** Camera and microphone use needs a current `camera_mic` consent (PRD 1.5): 403 otherwise. */
export async function requireCameraMicConsent(userId: string): Promise<void> {
  if (!(await hasCurrentConsent(userId, "camera_mic"))) {
    throw new AppError(
      403,
      "consent_required",
      "Please review and accept the camera and microphone notice before starting an interview.",
    );
  }
}

/** Finishing onboarding needs a current `terms` consent: 409 otherwise. */
export async function requireTermsConsent(userId: string): Promise<void> {
  if (!(await hasCurrentConsent(userId, "terms"))) {
    throw new AppError(409, "terms_required", "Please accept the Terms and Privacy Policy to continue.");
  }
}

/** Every recorded acceptance, for the data export. */
export async function exportConsents(userId: string) {
  await connectDb();
  return (await listConsents(userId)).map((c) => ({ ...c, acceptedAt: c.acceptedAt.toISOString() }));
}

export async function deleteUserData(userId: string): Promise<void> {
  await deleteConsents(userId);
}
