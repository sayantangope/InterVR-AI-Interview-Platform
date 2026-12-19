import "server-only";
import type { CandidateContext } from "@/modules/interview-session/context";
import { untrustedRule, wrapUntrusted, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "code-analysis-v1";

export interface CodeAnalysisPromptInput {
  ctx: CandidateContext;
  question: { text: string; expectedOutline?: string | null };
  code: string;
  language: string;
}

export function buildCodeAnalysisPrompt({ ctx, question, code, language }: CodeAnalysisPromptInput): BuiltPrompt {
  const level = ctx.year_of_study || "student";
  const system = `You are an expert code reviewer conducting a technical interview.
${untrustedRule("candidate_code")}

RULES:
- Only set has_counter_question to true if the answer is partial or has an interesting optimization opportunity worth probing
- line_feedback has at most 4 entries; focus on the most important lines
- suggested_fix must NOT reveal the full correct algorithm; give one short hint
- counter_question is a deep follow-up about their approach (optimization, edge cases, or a specific line); leave it empty if has_counter_question is false
- Be fair for the candidate's level (${level})`;

  const safeLanguage = language.replace(/[^\w+#.-]/g, "");
  const prompt = `INTERVIEW QUESTION: "${question.text}"
EXPECTED APPROACH: ${question.expectedOutline || "Not specified"}
CANDIDATE LEVEL: ${level}
TARGET ROLE: ${ctx.tech_stack || "Software Developer"}

SUBMITTED CODE:
${wrapUntrusted("candidate_code", code, ` language="${safeLanguage}"`)}`;

  return { system, prompt };
}
