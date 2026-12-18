import mongoose, { Schema, type InferSchemaType } from "mongoose";

const consentSchema = new Schema({
  userId: { type: String, required: true },
  kind: { type: String, enum: ["camera_mic", "terms"], required: true },
  version: { type: String, required: true },
  acceptedAt: { type: Date, default: Date.now, required: true },
});

export type ConsentDoc = InferSchemaType<typeof consentSchema>;
export const Consent =
  (mongoose.models.Consent as mongoose.Model<ConsentDoc>) ||
  mongoose.model<ConsentDoc>("Consent", consentSchema);
