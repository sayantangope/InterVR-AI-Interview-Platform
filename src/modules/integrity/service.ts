import "server-only";
import { connectDb } from "@/lib/db";
import { deleteAllForUser, findAllForUser, insertEvents, summarize, type NewIntegrityEvent } from "./repo";
import type { IntegrityEventInput } from "./schemas";
import { trustScoreFrom } from "./trust";

// Head pose / gaze limits. The client's own flags are never trusted: they are re-checked here.
const YAW_THRESHOLD = 15;
const PITCH_THRESHOLD = 12;
const GAZE_EDGE = 0.15;

/** The browser events that count against the candidate; the "came back" ones are not stored. */
const SCORING_BROWSER_EVENTS = new Set(["tab_hidden", "window_blur", "paste"]);

const round = (n: number) => Math.round(n * 100) / 100;

function toStoredEvent(event: IntegrityEventInput): NewIntegrityEvent | null {
  if (event.type === "gaze") {
    const lookingAway = Math.abs(event.yaw) > YAW_THRESHOLD || Math.abs(event.pitch) > PITCH_THRESHOLD;
    const offCenter =
      event.gazeX < GAZE_EDGE || event.gazeX > 1 - GAZE_EDGE || event.gazeY < GAZE_EDGE || event.gazeY > 1 - GAZE_EDGE;
    if (!lookingAway && !offCenter) return null;
    return {
      type: lookingAway ? "gaze_away" : "gaze_off_center",
      payload: { yaw: round(event.yaw), pitch: round(event.pitch), gazeX: round(event.gazeX), gazeY: round(event.gazeY) },
      clientTs: new Date(event.timestamp),
    };
  }
  if (!SCORING_BROWSER_EVENTS.has(event.type)) return null;
  return {
    type: event.type,
    payload: event.detail ? { detail: event.detail.slice(0, 40) } : undefined,
    clientTs: new Date(event.timestamp),
  };
}

/**
 * Stores a batch of proctoring events for a session the caller owns.
 * Insert-only: no read-modify-write of a shared document (P17). Returns how
 * many events were stored.
 */
export async function recordEvents(userId: string, sessionId: string, events: IntegrityEventInput[]): Promise<number> {
  const stored = events.map(toStoredEvent).filter((e): e is NewIntegrityEvent => e !== null);
  if (stored.length === 0) return 0;
  await connectDb();
  return insertEvents(userId, sessionId, stored);
}

/** Integrity summary built from stored events, never from the client (P18). */
export async function summarizeIntegrity(userId: string, sessionId: string) {
  await connectDb();
  return summarize(userId, sessionId);
}

/** Integrity summary plus the 0-100 trust score derived from it. */
export async function computeTrust(userId: string, sessionId: string) {
  const summary = await summarizeIntegrity(userId, sessionId);
  return { summary, trustScore: trustScoreFrom(summary) };
}

export async function deleteUserData(userId: string): Promise<void> {
  await deleteAllForUser(userId);
}

/** The user's integrity events (kept 180 days), for the data export. */
export async function exportUserData(userId: string) {
  await connectDb();
  return (await findAllForUser(userId)).map((e) => ({
    sessionId: String(e.sessionId),
    type: e.type,
    payload: e.payload ?? null,
    clientTime: e.clientTs?.toISOString() ?? null,
    recordedAt: e.serverTs.toISOString(),
  }));
}
