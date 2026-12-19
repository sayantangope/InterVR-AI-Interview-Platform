import mongoose, { Schema, type InferSchemaType } from "mongoose";

const reportSchema = new Schema(
  {
    sessionId: { type: Schema.Types.ObjectId, required: true }, // unique index
    userId: { type: String, required: true },
    overallScore: { type: Number, required: true, min: 0, max: 100 },
    recommendation: {
      type: String,
      enum: ["Strong Hire", "Hire", "Maybe", "No Hire"],
      required: true,
    },
    summary: { type: String, required: true },
    strengths: [String],
    areasToImprove: [String],
    trustScore: { type: Number, min: 0, max: 100 },
    integritySummary: {
      tabSwitches: { type: Number, default: 0, min: 0 },
      blurs: { type: Number, default: 0, min: 0 },
      pastes: { type: Number, default: 0, min: 0 },
      gazeFlags: { type: Number, default: 0, min: 0 },
      flagged: { type: Boolean, default: false },
    },
    durationMinutes: { type: Number, min: 0 },
    questionsAnswered: { type: Number, min: 0 },
    pdfKey: String,
    emailedAt: Date,
  },
  { timestamps: true },
);

export type ReportDoc = InferSchemaType<typeof reportSchema>;
export const Report =
  (mongoose.models.Report as mongoose.Model<ReportDoc>) ||
  mongoose.model<ReportDoc>("Report", reportSchema);
