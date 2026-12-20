import { api, readApiError } from "@/lib/api-client";

/** Browser helpers for the profile/resume API (same-origin, session cookie auth). */

export interface ProfileInput {
  fullName?: string; // onboarding only; later edited in the Account form
  institutionName?: string; // optional
  yearOfStudy: string;
  cgpa?: number;
  techStack: string;
}

/**
 * Uploads a resume PDF in two steps: the server picks the storage key and
 * returns where to PUT (a presigned S3 URL, or the app's own route locally),
 * then the browser sends the file there.
 */
export async function uploadResume(file: File): Promise<string> {
  const { resumeId, url, headers } = await api<{
    resumeId: string;
    url: string;
    headers: Record<string, string>;
  }>("/resumes/upload-url", {
    method: "POST",
    json: { contentType: file.type, size: file.size },
    fallback: "Failed to upload resume",
  });

  const put = await fetch(url, { method: "PUT", headers, body: file });
  if (!put.ok) throw await readApiError(put, "Failed to upload resume");
  return resumeId;
}

export async function saveProfile(values: ProfileInput): Promise<void> {
  const body: Record<string, unknown> = { ...values, onboardingCompleted: true };
  if (!values.institutionName?.trim()) delete body.institutionName;
  if (typeof values.cgpa !== "number" || !Number.isFinite(values.cgpa)) delete body.cgpa;
  await api("/me/profile", { method: "PATCH", json: body, fallback: "Failed to save profile" });
}

/** Fire-and-forget: Gemini parsing can take a while and must not block the form. */
export function startResumeParsing(resumeId: string): void {
  api(`/resumes/${resumeId}/parse`, { method: "POST" }).catch(() => {
    /* The resume stays in its current status; parsing can be retried. */
  });
}
