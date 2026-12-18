import { getActiveResume, getProfile } from "../profile-resume/repo";

/**
 * Candidate context for prompts, always loaded from the database (never from
 * the request). Keys keep the names the prompts already use.
 */
export interface CandidateContext {
  full_name?: string;
  institution_name?: string;
  year_of_study?: string;
  cgpa?: number;
  tech_stack?: string;
  processed_resume?: { skills?: string[] } & Record<string, unknown>;
}

export async function loadCandidateContext(userId: string): Promise<CandidateContext> {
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
