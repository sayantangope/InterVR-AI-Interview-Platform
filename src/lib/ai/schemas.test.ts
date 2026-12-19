import assert from "node:assert/strict";
import { test } from "node:test";
import { stubServerOnly } from "@/test/stub-server-only";

stubServerOnly();
const load = () => import("./schemas");

const grading = (over: Record<string, unknown> = {}) => ({
  accuracy_score: 8,
  depth_score: 7,
  communication_score: 9,
  overall_score: 8,
  feedback: "Good answer",
  needs_followup: false,
  is_complete: true,
  ...over,
});

test("clampScore pins values into range", async () => {
  const { clampScore } = await load();
  assert.equal(clampScore(-3), 0);
  assert.equal(clampScore(11.5), 10);
  assert.equal(clampScore(6.5), 6.5);
  assert.equal(clampScore(250, 0, 100), 100);
});

test("gradingSchema clamps every score to 0-10", async () => {
  const { gradingSchema } = await load();
  const out = gradingSchema.parse(
    grading({ accuracy_score: -2, depth_score: 99, communication_score: 10.5, confidence_score: 30, overall_score: 11 }),
  );
  assert.deepEqual(
    [out.accuracy_score, out.depth_score, out.communication_score, out.confidence_score, out.overall_score],
    [0, 10, 10, 10, 10],
  );
});

test("gradingSchema rejects missing fields, non-numeric scores and a follow-up with no question", async () => {
  const { gradingSchema } = await load();
  assert.equal(gradingSchema.safeParse(grading({ feedback: "" })).success, false);
  assert.equal(gradingSchema.safeParse(grading({ overall_score: "8" })).success, false);
  assert.equal(gradingSchema.safeParse(grading({ is_complete: undefined })).success, false);
  assert.equal(gradingSchema.safeParse(grading({ needs_followup: true, followup_question: "  " })).success, false);
  assert.equal(gradingSchema.safeParse(grading({ needs_followup: true, followup_question: "Why?" })).success, true);
});

test("questionSetSchema needs at least one question and defaults unknown category/difficulty", async () => {
  const { questionSetSchema } = await load();
  assert.equal(questionSetSchema.safeParse({ questions: [] }).success, false);
  assert.equal(questionSetSchema.safeParse({ questions: [{ question: "  " }] }).success, false);
  const out = questionSetSchema.parse({
    questions: [{ question: " What is a closure? ", category: "trivia", difficulty: "insane", extra: 1 }],
  });
  assert.deepEqual(out.questions[0], {
    question: "What is a closure?",
    category: "conceptual",
    difficulty: "medium",
    expected_answer_outline: "",
  });
});

test("codeAnalysisSchema clamps scores, limits line feedback to 4 and defaults optional fields", async () => {
  const { codeAnalysisSchema } = await load();
  const out = codeAnalysisSchema.parse({
    verdict: "partial",
    time_complexity: "O(n)",
    space_complexity: "O(1)",
    correctness_score: 14,
    quality_score: -1,
    line_feedback: Array.from({ length: 6 }, (_, i) => ({ line: i, comment: "c", severity: "bogus" })),
    overall_feedback: "ok",
  });
  assert.equal(out.correctness_score, 10);
  assert.equal(out.quality_score, 0);
  assert.equal(out.line_feedback.length, 4);
  assert.equal(out.line_feedback[0].severity, "info");
  assert.equal(out.has_counter_question, false);
  assert.equal(out.counter_question, "");
  assert.equal(codeAnalysisSchema.safeParse({ ...out, verdict: "great" }).success, false);
});

test("reportSchema rounds and clamps the score to 0-100 and drops an unknown recommendation", async () => {
  const { reportSchema } = await load();
  assert.equal(reportSchema.parse({ overall_score: 140.4, summary: "s" }).overall_score, 100);
  assert.equal(reportSchema.parse({ overall_score: -5, summary: "s" }).overall_score, 0);
  assert.equal(reportSchema.parse({ overall_score: 71.6, summary: "s" }).overall_score, 72);
  assert.equal(reportSchema.parse({ overall_score: 50, summary: "s", recommendation: "Definitely" }).recommendation, undefined);
  assert.equal(reportSchema.parse({ overall_score: 50, summary: "s", recommendation: "Hire" }).recommendation, "Hire");
  assert.equal(reportSchema.safeParse({ overall_score: 50, summary: "" }).success, false);
});

test("parsedResumeSchema tolerates nulls and missing sections and renames tech_stack", async () => {
  const { parsedResumeSchema } = await load();
  const empty = parsedResumeSchema.parse({ skills: ["Go"], education: null });
  assert.deepEqual(empty.skills, ["Go"]);
  assert.deepEqual(empty.experience, []);
  assert.deepEqual(empty.projects, []);
  assert.equal(empty.education, undefined);

  const full = parsedResumeSchema.parse({
    skills: [],
    projects: [{ name: "P", tech_stack: ["Next.js"], description: null }],
    education: { degree: "B.Tech", institution: null, year: "2025", gpa: "8.5" },
  });
  assert.deepEqual(full.projects[0], { name: "P", techStack: ["Next.js"], description: undefined });
  assert.equal(full.education!.institution, undefined);
});
