import "server-only";
import type { CandidateContext } from "@/modules/interview-session/context";
import { untrustedRule, wrapUntrusted, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "report-v1";

export interface ReportPromptQuestion {
  question: string;
  answer_transcript?: string | null;
  code_submission?: unknown;
  code_analysis?: { verdict?: string | null } | null;
  score?: { accuracy?: number; depth?: number; communication?: number } | null;
  feedback?: string | null;
}

export interface ReportPromptInput {
  ctx: CandidateContext;
  session: { topic: string; difficulty: string };
  questions: ReportPromptQuestion[];
}

export function buildReportPrompt({ ctx, session, questions }: ReportPromptInput): BuiltPrompt {
  const system = `You are an expert hiring manager generating a final interview report.
${untrustedRule("candidate_answer")}

REPORT RULES:
- overall_score is 0-100.
- summary is 2-3 sentences on overall performance.
- Give up to 3 strengths and up to 3 areas to improve.
- recommendation is one of: Strong Hire, Hire, Maybe, No Hire.`;

  const transcript = questions
    .map(
      (q, i) => `
Q${i + 1}: ${q.question}
Answer:
${wrapUntrusted("candidate_answer", q.answer_transcript || "(no spoken answer)")}
${q.code_submission ? `Code verdict: ${q.code_analysis?.verdict ?? "not analysed"}` : ""}
Scores: Accuracy ${q.score?.accuracy ?? "n/a"}/10, Depth ${q.score?.depth ?? "n/a"}/10, Communication ${q.score?.communication ?? "n/a"}/10
Feedback: ${q.feedback ?? "n/a"}`,
    )
    .join("\n\n");

  const prompt = `CANDIDATE: ${ctx.full_name || "Candidate"}
ROLE APPLIED: ${ctx.tech_stack || "Software Developer"}
INTERVIEW TOPIC: ${session.topic}
DIFFICULTY: ${session.difficulty}

FULL Q&A TRANSCRIPT:
${transcript}`;

  return { system, prompt };
}
