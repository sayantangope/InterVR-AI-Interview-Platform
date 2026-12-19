import { z } from "zod";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;

/**
 * PATCH /me/profile body: only the editable profile fields (PRD 4 write
 * rules). strictObject rejects anything else, e.g. plan or credits, with a 400.
 */
export const profilePatchSchema = z.strictObject({
  fullName: z.string().trim().min(2).max(200).optional(),
  institutionName: z.string().trim().min(2).max(200).optional(),
  yearOfStudy: z.string().trim().min(1).max(50).optional(),
  cgpa: z.number().min(0).max(10).optional(),
  country: z.string().trim().min(2).max(100).optional(),
  state: z.string().trim().min(2).max(100).optional(),
  techStack: z.string().trim().min(1).max(500).optional(),
  onboardingCompleted: z.boolean().optional(),
});
export type ProfilePatch = z.infer<typeof profilePatchSchema>;

/** POST /resumes/upload-url body: a PDF of at most 5 MB. */
export const resumeUploadSchema = z.strictObject({
  contentType: z.literal("application/pdf"),
  size: z.number().int().min(1).max(MAX_RESUME_BYTES),
});
export type ResumeUploadInput = z.infer<typeof resumeUploadSchema>;
