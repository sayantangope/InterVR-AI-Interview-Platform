/** Browser helpers for the profile/resume API (same-origin, Clerk cookie auth). */

export interface ProfileInput {
  fullName?: string; // onboarding only; later edited in the Account form
  country: string;
  state: string;
  institutionName: string;
  yearOfStudy: string;
  cgpa?: number;
  techStack: string;
}

async function errorMessage(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null);
  return typeof data?.error === "string" ? data.error : fallback;
}

/**
 * Uploads a resume PDF in two steps: the server picks the storage key and
 * returns where to PUT (a presigned S3 URL, or the app's own route locally),
 * then the browser sends the file there.
 */
export async function uploadResume(file: File): Promise<string> {
  const start = await fetch("/api/resumes/upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contentType: file.type, size: file.size }),
  });
  if (!start.ok) throw new Error(await errorMessage(start, "Failed to upload resume"));
  const { resumeId, url, headers } = (await start.json()) as {
    resumeId: string;
    url: string;
    headers: Record<string, string>;
  };

  const put = await fetch(url, { method: "PUT", headers, body: file });
  if (!put.ok) throw new Error(await errorMessage(put, "Failed to upload resume"));
  return resumeId;
}

export async function saveProfile(values: ProfileInput): Promise<void> {
  const body: Record<string, unknown> = { ...values, onboardingCompleted: true };
  if (typeof values.cgpa !== "number" || !Number.isFinite(values.cgpa)) delete body.cgpa;
  const res = await fetch("/api/me/profile", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to save profile"));
}

/** Fire-and-forget: Gemini parsing can take a while and must not block the form. */
export function startResumeParsing(resumeId: string): void {
  fetch("/api/process-resume", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ resumeId }),
  }).catch(() => {
    /* The resume stays in its current status; parsing can be retried. */
  });
}
