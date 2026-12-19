import { trusted } from "mongoose";
import { Profile, Resume, type ProfileDoc, type ResumeDoc } from "@/models";
import { assertUserId, toObjectId } from "@/lib/ids";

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

/** New resumes become the active one; older ones are kept but deactivated. */
export async function createResume(userId: string, storageKey: string) {
  const id = assertUserId(userId);
  const latest = await Resume.findOne({ userId: id }).sort({ version: -1 }).lean();
  const resume = await Resume.create({
    userId: id,
    storageKey,
    version: (latest?.version ?? 0) + 1,
    isActive: true,
  });
  await Resume.updateMany(
    { userId: id, _id: trusted({ $ne: resume._id }), isActive: true },
    { $set: { isActive: false } },
  );
  return resume;
}

/** The user's active resume in any status (processing, ready, failed). */
export function getLatestResume(userId: string) {
  return Resume.findOne({ userId: assertUserId(userId), isActive: true })
    .sort({ createdAt: -1 })
    .lean();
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

/** Plain-object shape of a parsed resume (what the parser produces). */
export interface ParsedResumeInput {
  skills?: string[];
  experience?: { role?: string; company?: string; duration?: string; highlights?: string[] }[];
  projects?: { name?: string; techStack?: string[]; description?: string }[];
  education?: { degree?: string; institution?: string; year?: string; gpa?: string };
  certifications?: string[];
  summary?: string;
}

export function setResumeParsed(userId: string, resumeId: string, parsed: ParsedResumeInput) {
  return Resume.updateOne(
    { _id: toObjectId(resumeId), userId: assertUserId(userId) },
    { $set: { parsed, status: "ready" } },
    { runValidators: true },
  );
}

/** Every resume a user uploaded, oldest first (data export). */
export function findAllResumes(userId: string) {
  return Resume.find({ userId: assertUserId(userId) }).sort({ createdAt: 1 }).lean();
}
