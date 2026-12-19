import type { ProfileDoc, ResumeDoc } from "@/models";

type ProfileLike = Pick<
  ProfileDoc,
  "fullName" | "institutionName" | "yearOfStudy" | "cgpa" | "country" | "state" | "techStack" | "onboardingCompleted"
> & { name?: string | null; email?: string | null; imageUrl?: string | null };

type ResumeLike = Pick<ResumeDoc, "status"> & { _id?: unknown; parsed?: unknown };

/**
 * Profile in the snake_case shape the UI already renders. Storage keys and
 * server-only fields (plan, credits) are never sent to the browser.
 */
export function toClientProfile(profile: ProfileLike, resume: ResumeLike | null) {
  return {
    full_name: profile.fullName ?? profile.name ?? "",
    email: profile.email ?? "",
    avatar_url: profile.imageUrl ?? null,
    institution_name: profile.institutionName ?? "",
    year_of_study: profile.yearOfStudy ?? "",
    cgpa: profile.cgpa ?? null,
    country: profile.country ?? "",
    state: profile.state ?? "",
    tech_stack: profile.techStack ?? "",
    onboarding_completed: Boolean(profile.onboardingCompleted),
    has_resume: resume !== null,
    resume_id: resume?._id ? String(resume._id) : null,
    resume_status: resume?.status ?? null,
    processed_resume: resume?.status === "ready" ? (resume.parsed ?? null) : null,
  };
}
