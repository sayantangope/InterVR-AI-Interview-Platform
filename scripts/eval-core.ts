import { z } from "zod";

/** One graded example. `expectedOverall` is the human anchor (0-10) for the overall score. */
export const evalCaseSchema = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  expectedOutline: z.string().optional(),
  difficulty: z.string().optional(),
  category: z.string().optional(),
  yearOfStudy: z.string().optional(),
  answer: z.string().min(1),
  expectedOverall: z.number().min(0).max(10),
});
export type EvalCase = z.infer<typeof evalCaseSchema>;

/** Parses a JSONL file. Blank lines are skipped; errors name the line. */
export function parseEvalFile(text: string): EvalCase[] {
  const cases: EvalCase[] = [];
  text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch {
      throw new Error(`evals line ${i + 1}: not valid JSON`);
    }
    const parsed = evalCaseSchema.safeParse(raw);
    if (!parsed.success) throw new Error(`evals line ${i + 1}: ${parsed.error.issues[0]?.message}`);
    cases.push(parsed.data);
  });
  const ids = cases.map((c) => c.id);
  const dup = ids.find((id, i) => ids.indexOf(id) !== i);
  if (dup) throw new Error(`evals: duplicate id "${dup}"`);
  if (cases.length === 0) throw new Error("evals: no cases found");
  return cases;
}

export interface CaseResult {
  id: string;
  expected: number;
  actual: number;
}

export interface DriftReport {
  /** Mean |actual - expected| as a share of the 0-10 scale (0.1 = 10%). */
  meanDrift: number;
  /** Cases whose own drift is over the threshold, worst first. */
  flagged: { id: string; expected: number; actual: number; drift: number }[];
  threshold: number;
  /** True when the mean drift is over the threshold: the run should fail. */
  failed: boolean;
}

/** PRD 6: flag drift over 10%. */
export function driftReport(results: CaseResult[], threshold = 0.1): DriftReport {
  if (results.length === 0) throw new Error("No results to compare.");
  const rows = results.map((r) => ({ ...r, drift: Math.abs(r.actual - r.expected) / 10 }));
  const meanDrift = rows.reduce((sum, r) => sum + r.drift, 0) / rows.length;
  const flagged = rows.filter((r) => r.drift > threshold).sort((a, b) => b.drift - a.drift);
  return { meanDrift, flagged, threshold, failed: meanDrift > threshold };
}
