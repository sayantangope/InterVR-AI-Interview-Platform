import "server-only";
import type { CandidateContext } from "@/modules/interview-session/context";
import { untrustedRule, wrapUntrusted, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "grade-v3";

export interface GradePromptInput {
  ctx: CandidateContext;
  /** From the session document, never from the request. */
  question: {
    text: string;
    expectedOutline?: string | null;
    difficulty?: string | null;
    category?: string | null;
  };
  answer: string;
}

export function buildGradePrompt({ ctx, question, answer }: GradePromptInput): BuiltPrompt {
  const level = ctx.year_of_study || "student";
  const system = `You are an expert technical interviewer grading a candidate's answer.
${untrustedRule("candidate_answer", "resume")}

GRADING RULES:
- Score accuracy, depth, communication, confidence and overall from 0 to 10.
- Grade fairly for the candidate's experience level (${level}).
- Be constructive and specific in your feedback.
- Only request a follow-up if the answer was significantly incomplete or vague; then give the follow-up question.`;

  const resume = ctx.processed_resume
    ? wrapUntrusted("resume", JSON.stringify(ctx.processed_resume, null, 2))
    : "No resume data available";

  const prompt = `CANDIDATE CONTEXT:
- Institution: ${ctx.institution_name || "Not specified"}
- Year of Study: ${ctx.year_of_study || "Not specified"}
- Target Role: ${ctx.tech_stack || "Software Developer"}

RESUME HIGHLIGHTS:
${resume}

QUESTION ASKED: "${question.text}"
EXPECTED ANSWER OUTLINE: ${question.expectedOutline || "Not specified"}
QUESTION DIFFICULTY: ${question.difficulty ?? "medium"}
QUESTION CATEGORY: ${question.category ?? "conceptual"}

CANDIDATE'S ANSWER:
${wrapUntrusted("candidate_answer", answer)}`;

  return { system, prompt };
}
