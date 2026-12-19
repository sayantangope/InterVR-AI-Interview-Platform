import "server-only";
import type { LLMProvider, LLMRequest, LLMResult } from "./providers";
import { MOCK_FIXTURES } from "./mock-fixtures";

/**
 * A model that never leaves the process: returns the canned reply for the
 * task, validated by the caller's own schema. Only used when AI_MOCKS=true,
 * which the environment schema refuses in production.
 */
export class MockProvider implements LLMProvider {
  readonly name = "mock";
  readonly model = "mock-1";

  async generateObject<T>(request: LLMRequest<T>): Promise<LLMResult<T>> {
    const fixture = MOCK_FIXTURES[request.task];
    if (fixture === undefined) throw new Error(`No mock reply for task "${request.task}".`);
    return {
      object: request.schema.parse(fixture),
      provider: this.name,
      model: this.model,
      latencyMs: 1,
      usage: { inputTokens: 0, outputTokens: 0 },
    };
  }
}
