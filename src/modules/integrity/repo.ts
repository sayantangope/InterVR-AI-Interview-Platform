import { IntegrityEvent } from "@/models";
import { assertUserId, toObjectId } from "@/lib/ids";

export interface NewIntegrityEvent {
  type: string;
  payload?: unknown;
  clientTs?: Date;
}

/** Insert-only (no read-modify-write, P17). The server stamps serverTs. */
export async function insertEvents(
  userId: string,
  sessionId: string,
  events: NewIntegrityEvent[],
): Promise<number> {
  if (events.length === 0) return 0;
  const docs = await IntegrityEvent.insertMany(
    events.map((e) => ({
      sessionId: toObjectId(sessionId),
      userId: assertUserId(userId),
      type: e.type,
      payload: e.payload,
      clientTs: e.clientTs,
      serverTs: new Date(),
    })),
  );
  return docs.length;
}

const GAZE_TYPES = ["gaze_away", "gaze_off_center", "looking_away"];

/** Server-side integrity summary built from stored events (P18). */
export async function summarize(userId: string, sessionId: string) {
  const rows = await IntegrityEvent.aggregate<{ _id: string; n: number }>([
    { $match: { sessionId: toObjectId(sessionId), userId: assertUserId(userId) } },
    { $group: { _id: "$type", n: { $sum: 1 } } },
  ]);
  const count = (...types: string[]) =>
    rows.filter((r) => types.includes(r._id)).reduce((sum, r) => sum + r.n, 0);
  const tabSwitches = count("tab_hidden");
  const blurs = count("window_blur");
  const pastes = count("paste");
  const gazeFlags = count(...GAZE_TYPES);
  return { tabSwitches, blurs, pastes, gazeFlags, flagged: tabSwitches >= 1 || pastes >= 1 };
}

/** Removes every event a user owns (account deletion). */
export function deleteAllForUser(userId: string) {
  return IntegrityEvent.deleteMany({ userId: assertUserId(userId) });
}

/** Every event a user owns, oldest first (data export). */
export function findAllForUser(userId: string) {
  return IntegrityEvent.find({ userId: assertUserId(userId) }).sort({ serverTs: 1 }).lean();
}
