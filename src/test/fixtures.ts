import { NextRequest } from "next/server";
import { Consent, InterviewSession, type SessionStatus } from "@/models";
import { CONSENT_VERSIONS, type ConsentKind } from "@/modules/consent/schemas";

export function jsonRequest(url: string, body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost${url}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

/** A session with `questions` unanswered questions, created directly in the test DB. */
export function seedSession(
  userId: string,
  opts: { status?: SessionStatus; questions?: number; duration?: string; startedAt?: Date } = {},
) {
  return InterviewSession.create({
    userId,
    topic: "React",
    difficulty: "Easy (Intern)",
    duration: opts.duration ?? "Short (15m)",
    tone: "Casual",
    interviewer: "male",
    status: opts.status ?? "ready",
    startedAt: opts.startedAt,
    questions: Array.from({ length: opts.questions ?? 2 }, (_, i) => ({
      position: i,
      text: `Question ${i + 1}?`,
      expectedOutline: "SECRET-OUTLINE",
      difficulty: "easy",
      category: "conceptual",
      attempts: [],
    })),
  });
}

/** What the grading model returns (snake_case), with optional overrides. */
export const gradingJson = (over: Record<string, unknown> = {}) => ({
  accuracy_score: 8,
  depth_score: 7,
  communication_score: 9,
  confidence_score: 8,
  overall_score: 8,
  feedback: "Good answer",
  needs_followup: false,
  followup_question: "",
  is_complete: true,
  ...over,
});

export const LONG_ANSWER =
  "I would use a React context with a reducer because it keeps the state predictable, avoids prop drilling, and makes the updates easy to test in isolation across the whole application.";

/** Route context for handlers without path params / with an `[id]` param (Next passes params as a Promise). */
export const noParams = { params: Promise.resolve({}) };
export const idParams = (id: string) => ({ params: Promise.resolve({ id }) });

export function getRequest(url: string, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost${url}`, { headers });
}

/** Records the current camera/mic and terms consents for these users (creating a session needs them). */
export async function grantConsent(userIds: string[], kinds: ConsentKind[] = ["camera_mic", "terms"]) {
  await Consent.insertMany(
    userIds.flatMap((userId) => kinds.map((kind) => ({ userId, kind, version: CONSENT_VERSIONS[kind], acceptedAt: new Date() }))),
  );
}
