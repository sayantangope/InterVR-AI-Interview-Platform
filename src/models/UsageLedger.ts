import mongoose, { Schema, type InferSchemaType } from "mongoose";

export const USAGE_KINDS = ["llm", "stt", "tts", "code", "interview"] as const;
export const USAGE_OPERATIONS = [
  "grade",
  "code_analysis",
  "questions",
  "report",
  "resume_parse",
  "stt",
  "tts",
  "interview",
] as const;
export const USAGE_UNITS = ["tokens", "audio_seconds", "characters", "interview"] as const;

/**
 * One row per metered event (PRD 4): every LLM, STT and TTS call, plus one
 * `interview` row per interview started (that is what the monthly quota counts).
 * Never holds prompts, transcripts or any candidate text.
 */
const usageLedgerSchema = new Schema(
  {
    userId: { type: String, required: true },
    orgId: Schema.Types.ObjectId,
    sessionId: Schema.Types.ObjectId,
    kind: { type: String, enum: USAGE_KINDS, required: true },
    provider: { type: String, required: true },
    /** tokens for llm, audio seconds for stt, characters for tts, 1 for an interview */
    units: { type: Number, required: true, min: 0 },
    /** Estimated, from the rate table in modules/billing/pricing.ts. */
    costUsd: { type: Number, required: true, min: 0 },
    operation: { type: String, enum: USAGE_OPERATIONS },
    model: { type: String, maxlength: 100 },
    unit: { type: String, enum: USAGE_UNITS },
    inputTokens: { type: Number, min: 0 },
    outputTokens: { type: Number, min: 0 },
    latencyMs: { type: Number, min: 0 },
  },
  { timestamps: true },
);

export type UsageLedgerDoc = InferSchemaType<typeof usageLedgerSchema>;
export const UsageLedger =
  (mongoose.models.UsageLedger as mongoose.Model<UsageLedgerDoc>) ||
  mongoose.model<UsageLedgerDoc>("UsageLedger", usageLedgerSchema);
