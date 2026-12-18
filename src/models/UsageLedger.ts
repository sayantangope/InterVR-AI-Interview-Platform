import mongoose, { Schema, type InferSchemaType } from "mongoose";

const usageLedgerSchema = new Schema(
  {
    userId: { type: String, required: true },
    orgId: Schema.Types.ObjectId,
    sessionId: Schema.Types.ObjectId,
    kind: { type: String, enum: ["llm", "stt", "tts", "code"], required: true },
    provider: { type: String, required: true },
    units: { type: Number, required: true, min: 0 },
    costUsd: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);

export type UsageLedgerDoc = InferSchemaType<typeof usageLedgerSchema>;
export const UsageLedger =
  (mongoose.models.UsageLedger as mongoose.Model<UsageLedgerDoc>) ||
  mongoose.model<UsageLedgerDoc>("UsageLedger", usageLedgerSchema);
