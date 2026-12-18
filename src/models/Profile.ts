import mongoose, { Schema, type InferSchemaType } from "mongoose";

// 1:1 with the Clerk user. userId is the Clerk user ID ("user_...").
const profileSchema = new Schema(
  {
    userId: { type: String, required: true },
    email: { type: String, trim: true },
    name: { type: String, trim: true },
    imageUrl: { type: String },
    fullName: { type: String, trim: true, maxlength: 200 },
    institutionName: { type: String, trim: true, maxlength: 200 },
    yearOfStudy: { type: String, trim: true, maxlength: 50 },
    cgpa: { type: Number, min: 0, max: 10 },
    country: { type: String, trim: true, maxlength: 100 },
    state: { type: String, trim: true, maxlength: 100 },
    techStack: { type: String, trim: true, maxlength: 500 },
    onboardingCompleted: { type: Boolean, default: false },
    // Server-only fields: never writable from the client.
    plan: { type: String, enum: ["free", "pro"], default: "free" },
    credits: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

export type ProfileDoc = InferSchemaType<typeof profileSchema>;
export const Profile =
  (mongoose.models.Profile as mongoose.Model<ProfileDoc>) ||
  mongoose.model<ProfileDoc>("Profile", profileSchema);
