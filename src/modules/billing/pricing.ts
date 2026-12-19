/**
 * Estimated provider prices (USD). These are ESTIMATES used to track cost per
 * interview against the PRD target (< $0.12 per 15-minute interview). They are
 * not invoices: confirm them against each provider's price page and update
 * here when prices or models change.
 *
 * Last reviewed: 2026-12-19 (not yet checked against the live price pages).
 */
export const RATES = {
  llm: {
    gemini: {
      /** Used for any Gemini model without its own entry in `models`. */
      default: { inputPerMillion: 0.1, outputPerMillion: 0.4 },
      models: {} as Record<string, { inputPerMillion: number; outputPerMillion: number }>,
    },
  },
  stt: { assemblyai: { perHour: 0.15 } }, // universal-2, prerecorded
  tts: { unrealspeech: { perMillionCharacters: 8 } },
} as const;

export type PricedCall =
  | { kind: "llm"; provider: string; model?: string; inputTokens?: number; outputTokens?: number }
  | { kind: "stt"; provider: string; audioSeconds: number }
  | { kind: "tts"; provider: string; characters: number };

export interface CostEstimate {
  costUsd: number;
  /** False when the provider has no rate (cost is then 0 and should be reported). */
  known: boolean;
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
const positive = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);

export function estimateCostUsd(call: PricedCall): CostEstimate {
  if (call.kind === "llm") {
    const providerRates = (RATES.llm as Record<string, (typeof RATES.llm)["gemini"] | undefined>)[call.provider];
    if (!providerRates) return { costUsd: 0, known: false };
    const rate = (call.model && providerRates.models[call.model]) || providerRates.default;
    const cost =
      (positive(call.inputTokens) * rate.inputPerMillion + positive(call.outputTokens) * rate.outputPerMillion) / 1e6;
    return { costUsd: round6(cost), known: true };
  }
  if (call.kind === "stt") {
    const rate = (RATES.stt as Record<string, { perHour: number } | undefined>)[call.provider];
    if (!rate) return { costUsd: 0, known: false };
    return { costUsd: round6((positive(call.audioSeconds) / 3600) * rate.perHour), known: true };
  }
  const rate = (RATES.tts as Record<string, { perMillionCharacters: number } | undefined>)[call.provider];
  if (!rate) return { costUsd: 0, known: false };
  return { costUsd: round6((positive(call.characters) / 1e6) * rate.perMillionCharacters), known: true };
}
