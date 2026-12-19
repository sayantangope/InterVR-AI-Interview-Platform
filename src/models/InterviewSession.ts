import mongoose, { Schema, type InferSchemaType } from "mongoose";

import { SESSION_STATUSES } from "./session-status";

export { SESSION_STATUSES, type SessionStatus } from "./session-status";

const score = { type: Number, min: 0, max: 10 };

const gradingSchema = new Schema(
  {
    accuracy: { ...score, required: true },
    depth: { ...score, required: true },
    communication: { ...score, required: true },
    confidence: score,
    overall: { ...score, required: true },
    feedback: { type: String, required: true },
    needsFollowup: { type: Boolean, default: false },
    followupQuestion: String,
    model: String,
    promptVersion: String,
    latencyMs: { type: Number, min: 0 },
  },
  { _id: false },
);

const codeAnalysisSchema = new Schema(
  {
    verdict: { type: String, enum: ["pass", "partial", "fail"] },
    timeComplexity: String,
    spaceComplexity: String,
    correctnessScore: score,
    qualityScore: score,
    testsPassed: { type: Number, min: 0 },
    feedback: String,
  },
  { _id: false },
);

const attemptSchema = new Schema(
  {
    attempt: { type: Number, required: true, min: 1 },
    transcript: { type: String, default: "", maxlength: 20_000 },
    code: { type: String, maxlength: 50_000 },
    codeLanguage: String,
    audioKey: String,
    durationMs: { type: Number, min: 0 },
    idempotencyKey: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
    grading: gradingSchema,
    codeAnalysis: codeAnalysisSchema,
  },
  { _id: false },
);

const questionSchema = new Schema(
  {
    position: { type: Number, required: true, min: 0 },
    questionBankId: Schema.Types.ObjectId,
    text: { type: String, required: true },
    expectedOutline: { type: String, default: "" },
    difficulty: { type: String, enum: ["easy", "medium", "hard"] },
    category: { type: String, enum: ["conceptual", "practical", "scenario", "coding"] },
    isFollowup: { type: Boolean, default: false },
    parentPosition: Number,
    attempts: { type: [attemptSchema], default: [] },
  },
  { _id: false },
);

export const REPORT_STEPS = ["scoring", "integrity", "writing", "saving", "emailing"] as const;
export type ReportStep = (typeof REPORT_STEPS)[number];

/** The LLM's report, held on the session between pipeline steps so a retry never calls the LLM twice. */
const reportDraftSchema = new Schema(
  {
    overallScore: { type: Number, required: true, min: 0, max: 100 },
    recommendation: { type: String, enum: ["Strong Hire", "Hire", "Maybe", "No Hire"], required: true },
    summary: { type: String, required: true },
    strengths: [String],
    areasToImprove: [String],
  },
  { _id: false },
);

const interviewSessionSchema = new Schema(
  {
    userId: { type: String, required: true },
    orgId: Schema.Types.ObjectId,
    templateId: Schema.Types.ObjectId,
    topic: { type: String, required: true, maxlength: 500 },
    difficulty: { type: String, required: true },
    duration: { type: String, required: true },
    tone: { type: String, required: true },
    interviewer: { type: String, enum: ["male", "female"], default: "male" },
    jdText: { type: String, maxlength: 10_000 },
    status: { type: String, enum: SESSION_STATUSES, default: "pending" },
    startedAt: Date,
    completedAt: Date,
    questions: { type: [questionSchema], default: [] },
    reportStep: { type: String, enum: REPORT_STEPS },
    reportDraft: reportDraftSchema,
  },
  { timestamps: true },
);

export type InterviewSessionDoc = InferSchemaType<typeof interviewSessionSchema>;
export const InterviewSession =
  (mongoose.models.InterviewSession as mongoose.Model<InterviewSessionDoc>) ||
  mongoose.model<InterviewSessionDoc>("InterviewSession", interviewSessionSchema);
