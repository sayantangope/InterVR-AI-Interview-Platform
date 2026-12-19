import "server-only";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateObject } from "ai";
import type { ZodType } from "zod";
import { getEnv } from "@/lib/env";
import { AiTimeoutError, AiUnavailableError, ModelOutputError } from "@/lib/model-output";
import { CircuitBreaker } from "./breaker";
import { MockProvider } from "./mock";
import { isTransientProviderError, withRetry, type RetryOptions } from "./retry";

/** PRD 6: LLM calls time out after 20 s (per attempt). */
export const DEFAULT_LLM_TIMEOUT_MS = 20_000;

export interface LLMFile {
  data: Buffer;
  mediaType: string;
}

/** What a call is for. Real providers ignore it; the mock uses it to pick a canned reply. */
export type LLMTask = "questions" | "grade" | "code_analysis" | "report" | "resume_parse";

export interface LLMRequest<T> {
  task: LLMTask;
  schema: ZodType<T>;
  /** Trusted instructions. Untrusted candidate data goes in `prompt`, delimited. */
  system?: string;
  prompt: string;
  /** Attached after the prompt, e.g. a resume PDF. */
  files?: LLMFile[];
  /** Cancels the call (e.g. the HTTP request's own signal). */
  signal?: AbortSignal;
  /** Per-attempt limit. Defaults to DEFAULT_LLM_TIMEOUT_MS. */
  timeoutMs?: number;
  /**
   * Extra attempts after a 5xx/408/429, with exponential backoff and jitter.
   * Default 2 (PRD 6). Calls that must fail fast (grading) pass 0.
   */
  maxRetries?: number;
}

export interface LLMResult<T> {
  object: T;
  /** The provider that actually answered (differs from the primary after a fallback). */
  provider: string;
  model: string;
  latencyMs: number;
  usage: { inputTokens?: number; outputTokens?: number };
}

/**
 * What the app needs from a model provider. Add a second provider by
 * implementing this and registering it in `getLLMProvider`.
 *
 * Contract: resolves with a schema-valid object; throws ModelOutputError when
 * the model's reply is unusable; lets provider errors (429, timeouts) through
 * untouched so routes can map them.
 */
export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  generateObject<T>(request: LLMRequest<T>): Promise<LLMResult<T>>;
}

/** The SDK's "model replied, but not with a valid object" family. */
const UNUSABLE_OUTPUT = new Set([
  "AI_NoObjectGeneratedError",
  "AI_TypeValidationError",
  "AI_JSONParseError",
]);

export function isUnusableOutputError(error: unknown): boolean {
  return error instanceof Error && UNUSABLE_OUTPUT.has(error.name);
}

function isAbortOrTimeout(error: unknown): boolean {
  const name = (error as { name?: unknown } | null)?.name;
  return name === "TimeoutError" || name === "AbortError";
}

export class GeminiProvider implements LLMProvider {
  readonly name = "gemini";
  get model(): string {
    return getEnv().GEMINI_MODEL;
  }
  private client?: ReturnType<typeof createGoogleGenerativeAI>;

  constructor(private readonly retryHooks: Pick<RetryOptions, "sleep" | "random" | "baseDelayMs"> = {}) {}

  async generateObject<T>(request: LLMRequest<T>): Promise<LLMResult<T>> {
    // Created on first use so importing this module never needs the key.
    this.client ??= createGoogleGenerativeAI({ apiKey: getEnv().GOOGLE_GEMINI_API_KEY });
    const started = performance.now();
    try {
      const result = await withRetry(
        () => {
          // Each attempt gets its own timeout; the caller's signal covers them all.
          const signals = [request.signal, AbortSignal.timeout(request.timeoutMs ?? DEFAULT_LLM_TIMEOUT_MS)];
          const active = signals.filter((s): s is AbortSignal => Boolean(s));
          return generateObject({
            model: this.client!(this.model),
            schema: request.schema,
            system: request.system,
            ...(request.files?.length
              ? {
                  messages: [
                    {
                      role: "user" as const,
                      content: [
                        { type: "text" as const, text: request.prompt },
                        ...request.files.map((f) => ({
                          type: "file" as const,
                          data: f.data,
                          mediaType: f.mediaType,
                        })),
                      ],
                    },
                  ],
                }
              : { prompt: request.prompt }),
            maxRetries: 0, // retries are ours (withRetry), not the SDK's
            abortSignal: active.length ? AbortSignal.any(active) : undefined,
          });
        },
        { retries: request.maxRetries ?? 2, signal: request.signal, ...this.retryHooks },
      );
      return {
        object: result.object as T,
        provider: this.name,
        model: this.model,
        latencyMs: Math.round(performance.now() - started),
        usage: {
          inputTokens: result.usage?.inputTokens,
          outputTokens: result.usage?.outputTokens,
        },
      };
    } catch (error) {
      // Never attach the SDK error: it carries the raw model text (candidate data).
      if (isUnusableOutputError(error)) throw new ModelOutputError();
      // Our own deadline fired (the caller did not cancel): a timeout, not a crash.
      if (!request.signal?.aborted && isAbortOrTimeout(error)) throw new AiTimeoutError();
      throw error;
    }
  }
}

/**
 * Wraps one or more providers (primary first) with a circuit breaker each.
 *
 * - A provider whose breaker is open is skipped.
 * - A transient failure (5xx/408/429, network error, timeout) counts against
 *   that provider's breaker and falls through to the next provider.
 * - Anything else (unusable output, a 4xx, the caller cancelling) is rethrown
 *   at once: another provider would not fix it.
 * - If every provider was skipped, throws AiUnavailableError (a 503).
 */
export class ResilientProvider implements LLMProvider {
  private readonly breakers: Map<LLMProvider, CircuitBreaker>;

  constructor(
    private readonly providers: LLMProvider[],
    makeBreaker: () => CircuitBreaker = () => new CircuitBreaker(),
  ) {
    if (providers.length === 0) throw new Error("ResilientProvider needs at least one provider.");
    this.breakers = new Map(providers.map((p) => [p, makeBreaker()]));
  }

  get name() {
    return this.providers[0].name;
  }
  get model() {
    return this.providers[0].model;
  }

  async generateObject<T>(request: LLMRequest<T>): Promise<LLMResult<T>> {
    let lastError: unknown;
    let attempted = false;
    for (const provider of this.providers) {
      const breaker = this.breakers.get(provider)!;
      if (!breaker.canRequest()) continue;
      attempted = true;
      try {
        const result = await provider.generateObject(request);
        breaker.onSuccess();
        return result;
      } catch (error) {
        if (error instanceof AiTimeoutError || isTransientProviderError(error)) {
          breaker.onFailure();
          lastError = error;
          continue; // fall back to the next provider, if any
        }
        breaker.onNeutral();
        throw error;
      }
    }
    if (!attempted) throw new AiUnavailableError();
    throw lastError;
  }
}

const REGISTRY: Record<string, () => LLMProvider> = {
  gemini: () => new GeminiProvider(),
};

function createProvider(name: string): LLMProvider {
  const make = REGISTRY[name];
  if (!make) throw new Error(`Unknown LLM provider "${name}".`);
  return make();
}

let cached: LLMProvider | undefined;

/**
 * The provider for this process: LLM_PROVIDER first (default gemini), then the
 * comma-separated LLM_FALLBACK_PROVIDERS in order. Register a new provider in
 * REGISTRY to make it available.
 */
export function getLLMProvider(): LLMProvider {
  if (cached) return cached;
  const env = getEnv();
  // End-to-end tests only (refused in production by the env schema): no network, no keys.
  if (env.AI_MOCKS) return (cached = new MockProvider());
  const names = [env.LLM_PROVIDER, ...env.LLM_FALLBACK_PROVIDERS].filter((n, i, all) => n && all.indexOf(n) === i);
  return (cached = new ResilientProvider(names.map(createProvider)));
}

/** Tests only: forget the cached provider so env changes take effect. */
export function resetLLMProviderForTests(): void {
  cached = undefined;
}
