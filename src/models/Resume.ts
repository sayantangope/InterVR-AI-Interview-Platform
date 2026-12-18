import mongoose, { Schema, type InferSchemaType } from "mongoose";

const experienceSchema = new Schema(
  { role: String, company: String, duration: String, highlights: [String] },
  { _id: false },
);
const projectSchema = new Schema(
  { name: String, techStack: [String], description: String },
  { _id: false },
);

const resumeSchema = new Schema(
  {
    userId: { type: String, required: true },
    storageKey: { type: String, required: true }, // resumes/<userId>/<uuid>.pdf
    status: {
      type: String,
      enum: ["uploaded", "processing", "ready", "failed"],
      default: "uploaded",
    },
    parsed: {
      skills: [String],
      experience: [experienceSchema],
      projects: [projectSchema],
      education: {
        degree: String,
        institution: String,
        year: String,
        gpa: String,
      },
      certifications: [String],
      summary: String,
    },
    version: { type: Number, default: 1, min: 1 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type ResumeDoc = InferSchemaType<typeof resumeSchema>;
export const Resume =
  (mongoose.models.Resume as mongoose.Model<ResumeDoc>) ||
  mongoose.model<ResumeDoc>("Resume", resumeSchema);
