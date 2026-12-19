import { z } from "zod";

const timestamp = z.number().int().positive().max(8_640_000_000_000_000);

const browserEventSchema = z.object({
  type: z.enum(["tab_hidden", "tab_visible", "window_blur", "window_focus", "paste"]),
  timestamp,
  detail: z.string().max(200).optional(),
});

/** A head-pose / gaze snapshot from the webcam. The server re-checks the thresholds. */
const gazeEventSchema = z.object({
  type: z.literal("gaze"),
  timestamp,
  yaw: z.number().finite(),
  pitch: z.number().finite(),
  gazeX: z.number().finite(),
  gazeY: z.number().finite(),
});

/**
 * POST /sessions/{id}/integrity-events body. Events only: the client's own
 * totals and flags are ignored. The report's integrity summary is computed on
 * the server from the stored events.
 */
export const integrityEventsSchema = z.strictObject({
  events: z.array(z.union([browserEventSchema, gazeEventSchema])).max(200),
});
export type IntegrityEventsInput = z.infer<typeof integrityEventsSchema>;
export type IntegrityEventInput = IntegrityEventsInput["events"][number];
