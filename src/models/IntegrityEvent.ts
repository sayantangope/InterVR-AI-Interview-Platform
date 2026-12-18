import mongoose, { Schema, type InferSchemaType } from "mongoose";

const integrityEventSchema = new Schema({
  sessionId: { type: Schema.Types.ObjectId, required: true },
  userId: { type: String, required: true },
  type: { type: String, required: true, maxlength: 50 },
  payload: { type: Schema.Types.Mixed },
  clientTs: Date,
  serverTs: { type: Date, default: Date.now, required: true }, // TTL index, 180 days
});

export type IntegrityEventDoc = InferSchemaType<typeof integrityEventSchema>;
export const IntegrityEvent =
  (mongoose.models.IntegrityEvent as mongoose.Model<IntegrityEventDoc>) ||
  mongoose.model<IntegrityEventDoc>("IntegrityEvent", integrityEventSchema);
