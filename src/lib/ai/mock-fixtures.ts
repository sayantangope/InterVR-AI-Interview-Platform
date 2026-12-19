import "server-only";
import type { LLMTask } from "./providers";

/**
 * Canned replies for end-to-end tests (AI_MOCKS=true). One per task, in the
 * raw shape the model would return; MockProvider passes each through the real
 * output schema, exactly as generateObject would, so a fixture that drifts from
 * its schema fails a unit test instead of a browser test.
 */

const CATEGORIES = ["conceptual", "practical", "scenario"] as const;

export const MOCK_FIXTURES: Record<LLMTask, unknown> = {
  // 15 is the most any duration asks for; the service keeps the first N. No coding
  // questions: those open the code editor, which the smoke test does not use.
  questions: {
    questions: Array.from({ length: 15 }, (_, i) => ({
      question: `Mock question ${i + 1}: explain a trade-off you have met in a real project.`,
      category: CATEGORIES[i % CATEGORIES.length],
      difficulty: "medium",
      expected_answer_outline: "A clear trade-off, the options considered, the decision and its result.",
    })),
  },
  grade: {
    accuracy_score: 8,
    depth_score: 7,
    communication_score: 8,
    confidence_score: 7,
    overall_score: 7.5,
    feedback: "Mock feedback: a clear answer with a sensible example. Add more detail on the trade-offs.",
    needs_followup: false,
    is_complete: true,
  },
  code_analysis: {
    verdict: "pass",
    time_complexity: "O(n)",
    space_complexity: "O(1)",
    correctness_score: 8,
    quality_score: 7,
    line_feedback: [],
    overall_feedback: "Mock analysis: correct and readable.",
    has_counter_question: false,
    counter_question: "",
    suggested_fix: "",
  },
  report: {
    overall_score: 78,
    summary: "Mock report: a solid interview with clear answers and room to add depth.",
    strengths: ["Clear communication", "Good use of examples"],
    areas_to_improve: ["Explain trade-offs in more detail"],
    recommendation: "Hire",
  },
  resume_parse: {
    skills: ["TypeScript", "React", "Node.js"],
    experience: [{ role: "Intern", company: "Mock Corp", duration: "3 months", highlights: ["Built a dashboard"] }],
    projects: [{ name: "Mock project", tech_stack: ["React"], description: "A sample project." }],
    education: { degree: "B.Tech", institution: "Mock Institute", year: "2027", gpa: "8.5" },
    certifications: [],
    summary: "Mock candidate summary.",
  },
};

/** What mock speech-to-text "hears". */
export const MOCK_TRANSCRIPT = "This is a mock transcript of a spoken answer about trade-offs in a project.";
