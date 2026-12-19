import "server-only";
import { currentUser } from "@clerk/nextjs/server";
import { buildResumePrompt } from "@/lib/ai/prompts/resume";
import type { CandidateContext } from "@/lib/ai/prompts/shared";
import { getLLMProvider } from "@/lib/ai/providers";
import { parsedResumeSchema } from "@/lib/ai/schemas";
import { connectDb } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { AppError, badRequest, notFound, payloadTooLarge, unsupportedType } from "@/lib/errors";
import { getStorage, isResumeKeyOwnedBy, newResumeKey } from "@/lib/storage";
import { asPlan, recordLlmUsage, type Plan } from "../billing/service";
import { requireTermsConsent } from "../consent/service";
import { fieldsFromClerkUser, fieldsFromWebhookUser } from "./clerk-profile";
import { makeGetOrCreateProfile } from "./get-or-create";
import {
  createResume,
  deleteProfileData,
  findAllResumes,
  getActiveResume,
  getLatestResume,
  getProfile,
  getResume,
  setResumeParsed,
  setResumeStatus,
  updateEditableProfile,
  upsertProfileFromClerk,
} from "./repo";
import { MAX_RESUME_BYTES, type ProfilePatch, type ResumeUploadInput } from "./schemas";
import { toClientProfile } from "./serializers";

const create = makeGetOrCreateProfile({
  getProfile,
  loadClerkFields: async () => {
    const user = await currentUser();
    return user ? fieldsFromClerkUser(user) : {};
  },
  upsert: upsertProfileFromClerk,
});

/** The profile, created from the signed-in Clerk user if the webhook has not arrived yet. */
export async function getOrCreateProfile(userId: string) {
  await connectDb();
  return create(userId);
}

/** The user's plan, read from the database. A missing profile or unknown value means free. */
export async function getPlan(userId: string): Promise<Plan> {
  await connectDb();
  return asPlan((await getProfile(userId))?.plan);
}

/** The profile plus its latest resume, in the shape the UI reads. */
export async function getProfileView(userId: string) {
  const profile = await getOrCreateProfile(userId);
  return toClientProfile(profile, await getLatestResume(userId));
}

export async function updateProfile(userId: string, patch: ProfilePatch) {
  // Finishing onboarding needs the current Terms and Privacy Policy accepted (409 terms_required).
  if (patch.onboardingCompleted === true) await requireTermsConsent(userId);
  await getOrCreateProfile(userId); // make sure the document exists
  const updated = await updateEditableProfile(userId, patch);
  return toClientProfile(updated!, await getLatestResume(userId));
}

/** Where to send the candidate an email, and what to call them. Read from the database. */
export async function getContactInfo(userId: string): Promise<{ email?: string; firstName?: string }> {
  await connectDb();
  const profile = await getProfile(userId);
  const name = (profile?.fullName ?? profile?.name ?? "").trim();
  return { email: profile?.email || undefined, firstName: name.split(/\s+/)[0] || undefined };
}

/** Candidate context for prompts, always loaded from the database (never from the request). */
export async function getCandidateContext(userId: string): Promise<CandidateContext> {
  await connectDb();
  const [profile, resume] = await Promise.all([getProfile(userId), getActiveResume(userId)]);
  return {
    full_name: profile?.fullName ?? profile?.name ?? undefined,
    institution_name: profile?.institutionName ?? undefined,
    year_of_study: profile?.yearOfStudy ?? undefined,
    cgpa: profile?.cgpa ?? undefined,
    tech_stack: profile?.techStack ?? undefined,
    processed_resume: resume?.parsed ? JSON.parse(JSON.stringify(resume.parsed)) : undefined,
  };
}

/**
 * Step 1 of a resume upload. The server picks the storage key, records the
 * Resume (status "uploaded") and says where the browser should PUT the file:
 * a presigned S3 URL, or this app's own PUT route with the local driver.
 */
export async function createResumeUpload(userId: string, { size, contentType }: ResumeUploadInput) {
  await connectDb();
  const key = newResumeKey(userId);
  const presigned = await getStorage().presignPut(key, contentType, size);
  const resume = await createResume(userId, key);
  const resumeId = String(resume._id);
  return {
    resumeId,
    url: presigned?.url ?? `/api/v1/resumes/${resumeId}/file`,
    headers: presigned?.headers ?? { "Content-Type": contentType },
  };
}

/**
 * Upload target for STORAGE_DRIVER=local only (S3 uses presigned URLs and the
 * browser never reaches this). Same limits as the S3 path.
 */
export async function storeLocalResumeFile(
  userId: string,
  resumeId: string,
  file: { contentType: string | null; declaredLength: number; readBytes: () => Promise<Buffer> },
): Promise<void> {
  if (getEnv().STORAGE_DRIVER !== "local") throw notFound();
  await connectDb();
  const resume = await getResume(userId, resumeId);
  // Only a freshly created resume can receive a file, and only once.
  if (!resume || resume.status !== "uploaded" || !isResumeKeyOwnedBy(resume.storageKey, userId)) {
    throw notFound("Resume not found.");
  }
  if (file.contentType !== "application/pdf") throw unsupportedType("Please upload a PDF file.");
  if (file.declaredLength > MAX_RESUME_BYTES) throw payloadTooLarge("Your resume must be 5 MB or smaller.");

  const bytes = await file.readBytes();
  if (bytes.length === 0) throw badRequest("That file is empty.");
  if (bytes.length > MAX_RESUME_BYTES) throw payloadTooLarge("Your resume must be 5 MB or smaller.");
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw unsupportedType("Please upload a PDF file.");

  await getStorage().put(resume.storageKey, bytes);
}

/** Reads the uploaded PDF, extracts structured data with the LLM and stores it on the resume. */
export async function parseResume(userId: string, resumeId: string): Promise<void> {
  await connectDb();
  // Only the owner can see it, and its key must live under resumes/<userId>/
  // (never a client-supplied path).
  const resume = await getResume(userId, resumeId);
  if (!resume || !isResumeKeyOwnedBy(resume.storageKey, userId)) throw notFound("Resume not found.");

  // The upload goes straight to the store, so check that it finished and is a PDF.
  const pdf = await getStorage().get(resume.storageKey).catch(() => null);
  if (!pdf) {
    throw new AppError(409, "not_uploaded", "Your resume upload did not finish. Please upload it again.");
  }
  if (pdf.subarray(0, 5).toString("latin1") !== "%PDF-") {
    await setResumeStatus(userId, resumeId, "failed");
    throw unsupportedType("That file is not a PDF. Please upload your resume as a PDF.");
  }

  try {
    await setResumeStatus(userId, resumeId, "processing");
    // The provider validates the reply against the schema. Never log the
    // result: it contains the candidate's resume.
    const result = await getLLMProvider().generateObject({
      task: "resume_parse",
      schema: parsedResumeSchema,
      ...buildResumePrompt(),
      files: [{ data: pdf, mediaType: "application/pdf" }],
      timeoutMs: 45_000, // reading a whole PDF takes longer than the 20 s default
    });
    await recordLlmUsage(userId, "resume_parse", result);
    const parsed = result.object;
    await setResumeParsed(userId, resumeId, parsed);
  } catch (error) {
    await setResumeStatus(userId, resumeId, "failed").catch(() => {});
    throw error;
  }
}

/** Clerk `user.created` / `user.updated`: idempotent, sparse events never wipe data. */
export function upsertProfileFromWebhook(userId: string, user: Parameters<typeof fieldsFromWebhookUser>[0]) {
  return upsertProfileFromClerk(userId, fieldsFromWebhookUser(user));
}

/** Removes the profile and resume documents (stored files are removed by the caller). */
export async function deleteUserData(userId: string): Promise<void> {
  await deleteProfileData(userId);
}

/**
 * Everything we hold about the profile and resumes, for the data export. Storage
 * keys are internal and left out; each resume file comes as a short-lived
 * download link when the storage driver can make one (S3), otherwise null.
 */
export async function exportUserData(userId: string) {
  await connectDb();
  const [profile, resumes] = await Promise.all([getProfile(userId), findAllResumes(userId)]);
  const storage = getStorage();
  return {
    profile: profile && {
      email: profile.email ?? null,
      name: profile.name ?? null,
      fullName: profile.fullName ?? null,
      institutionName: profile.institutionName ?? null,
      yearOfStudy: profile.yearOfStudy ?? null,
      cgpa: profile.cgpa ?? null,
      country: profile.country ?? null,
      state: profile.state ?? null,
      techStack: profile.techStack ?? null,
      onboardingCompleted: Boolean(profile.onboardingCompleted),
      plan: profile.plan ?? "free",
      createdAt: profile.createdAt?.toISOString() ?? null,
    },
    resumes: await Promise.all(
      resumes.map(async (r) => ({
        id: String(r._id),
        uploadedAt: r.createdAt?.toISOString() ?? null,
        status: r.status,
        version: r.version,
        isActive: r.isActive,
        parsed: r.parsed ? JSON.parse(JSON.stringify(r.parsed)) : null,
        fileUrl: await storage.presignGet(r.storageKey).catch(() => null),
      })),
    ),
  };
}
