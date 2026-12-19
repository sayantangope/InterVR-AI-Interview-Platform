import { exportUserData as exportUsage } from "../billing/service";
import { exportConsents } from "../consent/service";
import { exportUserData as exportIntegrity } from "../integrity/service";
import { exportUserData as exportSessions } from "../interview-session/service";
import { exportUserData as exportProfile } from "../profile-resume/service";
import { exportUserData as exportReports } from "../reporting/service";

export const EXPORT_FORMAT = "intervr-export-v1";

/** What we know about the person from the sign-in provider (injected: Clerk in the app, a stub in tests). */
export interface ClerkAccountInfo {
  email: string | null;
  name: string | null;
  username: string | null;
  createdAt: string | null;
}

/**
 * Everything the app holds about one user (DPDP/GDPR access and portability,
 * PRD 1.5): each module exports only its own data, filtered by this user.
 * Nothing here takes a user id from the request.
 */
export async function exportAllUserData(userId: string, deps: { getAccount: (userId: string) => Promise<ClerkAccountInfo | null> }) {
  const [account, profile, sessions, reports, integrityEvents, consents, usage] = await Promise.all([
    deps.getAccount(userId).catch(() => null), // the export must not fail because the sign-in provider is slow
    exportProfile(userId),
    exportSessions(userId),
    exportReports(userId),
    exportIntegrity(userId),
    exportConsents(userId),
    exportUsage(userId),
  ]);
  return {
    format: EXPORT_FORMAT,
    exportedAt: new Date().toISOString(),
    notes: [
      "Resume file links expire after 5 minutes; download the files straight away. A null link means the file is not available for direct download.",
      "Camera video is never uploaded or stored. Voice recordings are not kept after transcription.",
    ],
    account,
    profile: profile.profile,
    resumes: profile.resumes,
    interviews: sessions,
    reports,
    integrityEvents,
    consents,
    usage,
  };
}
