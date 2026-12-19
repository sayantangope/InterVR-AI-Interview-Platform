import { z } from "zod";

export const CONSENT_KINDS = ["camera_mic", "terms"] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];

/**
 * The version of each consent text people are asked to accept. Bump a value
 * when the matching screen, privacy policy or terms change in a way that needs
 * fresh consent: everyone is then asked again. The server picks the version,
 * the client never sends one. (Draft pages show the same string.)
 */
export const CONSENT_VERSIONS: Record<ConsentKind, string> = {
  camera_mic: "2026-12-v1",
  terms: "2026-12-v1",
};

/** POST /me/consents body. */
export const recordConsentSchema = z.strictObject({
  kind: z.enum(CONSENT_KINDS),
});
export type RecordConsentInput = z.infer<typeof recordConsentSchema>;
