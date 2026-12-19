import "server-only";
import type { CandidateContext } from "./shared";
import { untrustedRule, wrapUntrusted, type BuiltPrompt } from "./shared";

export const PROMPT_VERSION = "questions-v2";

export interface QuestionsPromptInput {
  ctx: CandidateContext;
  session: { topic: string; difficulty: string; tone: string; jdText?: string | null };
  questionCount: number;
}

export function buildQuestionsPrompt({ ctx, session, questionCount }: QuestionsPromptInput): BuiltPrompt {
  const system = `You are an expert technical interviewer. Generate exactly ${questionCount} interview questions.
${untrustedRule("resume", "job_description")}

INSTRUCTIONS:
- Questions should be progressively harder
- Tailor questions based on the candidate's resume, projects, and experience level
- Include a mix of conceptual, practical, and scenario-based questions
- For coding topics, include at least 1-2 code-related questions
- If the candidate's resume mentions relevant projects, ask about them
- If a job description is provided, align the questions with its required skills and responsibilities, weighted together with the selected topics, and probe where the JD and the resume overlap or differ
- Each question needs a category, a difficulty and a short expected answer outline
- Generate exactly ${questionCount} questions`;

  const resume = ctx.processed_resume
    ? JSON.stringify(ctx.processed_resume, null, 2)
    : "No resume data available";

  const jd = session.jdText?.trim()
    ? `\n\nJOB DESCRIPTION:\n${wrapUntrusted("job_description", session.jdText.trim())}`
    : "";

  const prompt = `CANDIDATE CONTEXT:
- Name: ${ctx.full_name || "Candidate"}
- Institution: ${ctx.institution_name || "Not specified"}
- Year of Study: ${ctx.year_of_study || "Not specified"}
- CGPA: ${ctx.cgpa || "Not specified"}
- Target Role: ${ctx.tech_stack || "Software Developer"}

RESUME HIGHLIGHTS:
${wrapUntrusted("resume", resume)}${jd}

INTERVIEW CONFIGURATION:
- Topic: ${session.topic}
- Difficulty: ${session.difficulty}
- Tone: ${session.tone} (be ${session.tone.toLowerCase()} in your questioning style)`;

  return { system, prompt };
}
