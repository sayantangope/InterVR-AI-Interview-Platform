import { DIFFICULTIES, type Difficulty } from "./difficulty";

export interface Prefill {
  topics?: string[];
  difficulty?: Difficulty;
}

/**
 * Reads the "practise this next" link (`?topics=A,B&difficulty=...`) into setup
 * values. Only values the form already offers are kept (the server checks them
 * again on create), so an edited link can never put anything else on the form.
 */
export function parsePrefill(params: URLSearchParams, availableTopics: readonly string[]): Prefill {
  const topics = [
    ...new Set(
      (params.get("topics") ?? "")
        .split(",")
        .map((t) => t.trim())
        .filter((t) => availableTopics.includes(t)),
    ),
  ];
  const difficulty = DIFFICULTIES.find((d) => d === params.get("difficulty"));
  return { ...(topics.length ? { topics } : {}), ...(difficulty ? { difficulty } : {}) };
}
