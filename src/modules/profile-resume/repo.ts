import { Profile, Resume, type ProfileDoc, type ResumeDoc } from "@/models";
import { assertUserId, toObjectId } from "../ids";

/** The only fields a client may change on a profile (PRD section 4 write rules). */
export const EDITABLE_PROFILE_FIELDS = [
  "fullName",
  "institutionName",
  "yearOfStudy",
  "cgpa",
  "country",
  "state",
  "techStack",
  "onboardingCompleted",
] as const;
type EditableField = (typeof EDITABLE_PROFILE_FIELDS)[number];

export function getProfile(userId: string) {
  return Profile.findOne({ userId: assertUserId(userId) }).lean();
}

/** Idempotent create used by the Clerk webhook and the getOrCreateProfile fallback. */
export function upsertProfileFromClerk(
  userId: string,
  data: { email?: string; name?: string; imageUrl?: string },
) {
  // Only set fields Clerk actually sent, so a sparse event never wipes data.
  const set: Record<string, string> = {};
  for (const key of ["email", "name", "imageUrl"] as const) {
    if (data[key]) set[key] = data[key];
  }
  return Profile.findOneAndUpdate(
    { userId: assertUserId(userId) },
    { $set: set, $setOnInsert: { onboardingCompleted: false } },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();
}

/** Applies only whitelisted fields; anything else in `input` is ignored. */
export function updateEditableProfile(
  userId: string,
  input: Partial<Pick<ProfileDoc, EditableField>>,
) {
  const update: Record<string, unknown> = {};
  for (const field of EDITABLE_PROFILE_FIELDS) {
    if (input[field] !== undefined) update[field] = input[field];
  }
  return Profile.findOneAndUpdate(
    { userId: assertUserId(userId) },
    { $set: update },
    { returnDocument: "after", runValidators: true },
  ).lean();
}

export function deleteProfileData(userId: string) {
  return Promise.all([
    Profile.deleteOne({ userId: assertUserId(userId) }),
    Resume.deleteMany({ userId }),
  ]);
}

export function createResume(userId: string, storageKey: string) {
  return Resume.create({ userId: assertUserId(userId), storageKey });
}

export function getResume(userId: string, resumeId: string) {
  return Resume.findOne({ _id: toObjectId(resumeId), userId: assertUserId(userId) }).lean();
}

export function getActiveResume(userId: string) {
  return Resume.findOne({ userId: assertUserId(userId), isActive: true, status: "ready" })
    .sort({ createdAt: -1 })
    .lean();
}

export function setResumeStatus(userId: string, resumeId: string, status: ResumeDoc["status"]) {
  return Resume.updateOne(
    { _id: toObjectId(resumeId), userId: assertUserId(userId) },
    { $set: { status } },
  );
}

export function setResumeParsed(
  userId: string,
  resumeId: string,
  parsed: NonNullable<ResumeDoc["parsed"]>,
) {
  return Resume.updateOne(
    { _id: toObjectId(resumeId), userId: assertUserId(userId) },
    { $set: { parsed, status: "ready" } },
    { runValidators: true },
  );
}
