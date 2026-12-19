import "server-only";
import { z } from "zod";

/**
 * Output schemas for every LLM call. They are passed to generateObject, so the
 * provider is asked for this shape and the SDK validates the reply. Model
 * output is untrusted: scores are clamped here, never stored as-is (PRD 6).
 */

/** Pulls a number into [min, max]. Used for every model-produced score. */
export const clampScore = (n: number, min = 0, max = 10) => Math.min(max, Math.max(min, n));

const score10 = z.number().transform((n) => clampScore(n));

// ── Question set ────────────────────────────────────────────────────────────
export const QUESTION_CATEGORIES = ["conceptual", "practical", "scenario", "coding"] as const;
export const QUESTION_DIFFICULTIES = ["easy", "medium", "hard"] as const;

export const generatedQuestionSchema = z.object({
  question: z.string().trim().min(1).max(2000),
  category: z.enum(QUESTION_CATEGORIES).catch("conceptual"),
  difficulty: z.enum(QUESTION_DIFFICULTIES).catch("medium"),
  expected_answer_outline: z.string().max(4000).catch(""),
});

export const questionSetSchema = z.object({
  questions: z.array(generatedQuestionSchema).min(1).max(30),
});
export type QuestionSet = z.infer<typeof questionSetSchema>;

// ── Grading (one answer) ────────────────────────────────────────────────────
export const gradingSchema = z
  .object({
    accuracy_score: score10,
    depth_score: score10,
    communication_score: score10,
    confidence_score: score10.optional(),
    overall_score: score10,
    feedback: z.string().trim().min(1).max(4000),
    needs_followup: z.boolean(),
    followup_question: z.string().max(1000).optional(),
    is_complete: z.boolean(),
  })
  .refine((g) => !g.needs_followup || Boolean(g.followup_question?.trim()), {
    message: "followup_question is required when needs_followup is true",
    path: ["followup_question"],
  });
export type Grading = z.infer<typeof gradingSchema>;

// ── Code analysis ───────────────────────────────────────────────────────────
export const codeAnalysisSchema = z.object({
  verdict: z.enum(["pass", "partial", "fail"]),
  time_complexity: z.string().max(200),
  space_complexity: z.string().max(200),
  correctness_score: score10,
  quality_score: score10,
  line_feedback: z
    .array(
      z.object({
        line: z.number(),
        comment: z.string().max(1000),
        severity: z.enum(["info", "warning", "error"]).catch("info"),
      }),
    )
    .catch([])
    .transform((list) => list.slice(0, 4)),
  overall_feedback: z.string().max(3000),
  has_counter_question: z.boolean().catch(false),
  counter_question: z.string().max(1000).catch(""),
  suggested_fix: z.string().max(1000).catch(""),
});
export type CodeAnalysis = z.infer<typeof codeAnalysisSchema>;

// ── Final report ────────────────────────────────────────────────────────────
export const RECOMMENDATIONS = ["Strong Hire", "Hire", "Maybe", "No Hire"] as const;

export const reportSchema = z.object({
  overall_score: z.number().transform((n) => Math.round(clampScore(n, 0, 100))),
  summary: z.string().trim().min(1).max(3000),
  strengths: z.array(z.string().max(500)).max(10).catch([]),
  areas_to_improve: z.array(z.string().max(500)).max(10).catch([]),
  recommendation: z.enum(RECOMMENDATIONS).optional().catch(undefined),
});
export type ReportOutput = z.infer<typeof reportSchema>;

// ── Parsed resume ───────────────────────────────────────────────────────────
const text = z
  .string()
  .nullish()
  .transform((v) => v ?? undefined);
const textList = z.array(z.string()).catch([]);

export const parsedResumeSchema = z.object({
  skills: textList,
  experience: z
    .array(z.object({ role: text, company: text, duration: text, highlights: textList }))
    .catch([]),
  projects: z
    .array(z.object({ name: text, tech_stack: textList, description: text }))
    .catch([])
    .transform((list) => list.map(({ tech_stack, ...rest }) => ({ ...rest, techStack: tech_stack }))),
  education: z
    .object({ degree: text, institution: text, year: text, gpa: text })
    .nullish()
    .catch(undefined)
    .transform((v) => v ?? undefined),
  certifications: textList,
  summary: text,
});
export type ParsedResume = z.infer<typeof parsedResumeSchema>;
