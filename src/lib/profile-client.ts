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

/** Uploads a resume PDF; the server validates it and picks the storage key. */
export async function uploadResume(file: File): Promise<string> {
  const form = new FormData();
  form.set("file", file);
  const res = await fetch("/api/me/resume", { method: "POST", body: form });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to upload resume"));
  const data = await res.json();
  return data.resumeId as string;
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
