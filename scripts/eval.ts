import { readFile } from "node:fs/promises";
import { applyGradingRules } from "../src/lib/ai/rules";
import { buildGradePrompt, PROMPT_VERSION } from "../src/lib/ai/prompts/grade";
import { getLLMProvider } from "../src/lib/ai/providers";
import { gradingSchema } from "../src/lib/ai/schemas";
import { driftReport, parseEvalFile, type CaseResult } from "./eval-core";

/**
 * Grades every case in evals/grading.jsonl with the live model and compares the
 * overall score to the human anchor. Exits 1 if mean drift is over 10% (PRD 6).
 * Costs one LLM call per case; needs GOOGLE_GEMINI_API_KEY. Not run in CI.
 *
 *   pnpm eval [path/to/cases.jsonl]
 */
async function main() {
  const file = process.argv[2] ?? "evals/grading.jsonl";
  const cases = parseEvalFile(await readFile(file, "utf8"));
  const llm = getLLMProvider();
  console.log(`Grading ${cases.length} cases with ${llm.model} (${PROMPT_VERSION})\n`);

  const results: CaseResult[] = [];
  for (const c of cases) {
    const built = buildGradePrompt({
      ctx: { year_of_study: c.yearOfStudy },
      question: { text: c.question, expectedOutline: c.expectedOutline, difficulty: c.difficulty, category: c.category },
      answer: c.answer,
    });
    try {
      const { object } = await llm.generateObject({ task: "grade", schema: gradingSchema, ...built });
      // Same rules the grade route applies, so the eval measures what users get.
      const actual = applyGradingRules(object, c.answer).overall_score;
      results.push({ id: c.id, expected: c.expectedOverall, actual });
      console.log(`${c.id.padEnd(28)} expected ${String(c.expectedOverall).padStart(4)}  got ${actual.toFixed(1).padStart(4)}`);
    } catch (error) {
      console.error(`${c.id.padEnd(28)} FAILED (${error instanceof Error ? error.name : "error"})`);
      process.exitCode = 1;
    }
  }
  if (results.length === 0) return;

  const report = driftReport(results);
  console.log(`\nMean drift: ${(report.meanDrift * 100).toFixed(1)}% (limit ${report.threshold * 100}%)`);
  for (const f of report.flagged) {
    console.log(`  flagged ${f.id}: expected ${f.expected}, got ${f.actual.toFixed(1)} (${(f.drift * 100).toFixed(0)}%)`);
  }
  if (report.failed) {
    console.error("\nDrift is over the limit: review the prompt or update the anchors in evals/grading.jsonl.");
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
