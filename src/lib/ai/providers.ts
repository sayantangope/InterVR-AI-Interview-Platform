import "server-only";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { generateObject } from "ai";
import type { ZodType } from "zod";
import { GEMINI_MODEL } from "@/lib/ai-model";
import { ModelOutputError } from "@/lib/model-output";

export interface LLMFile {
  data: Buffer;
  mediaType: string;
}

export interface LLMRequest<T> {
  schema: ZodType<T>;
  /** Trusted instructions. Untrusted candidate data goes in `prompt`, delimited. */
  system?: string;
  prompt: string;
  /** Attached after the prompt, e.g. a resume PDF. */
  files?: LLMFile[];
  /** Cancels the call (e.g. the HTTP request's own signal). */
  signal?: AbortSignal;
  timeoutMs?: number;
  /** SDK-level retries; routes that must fail fast pass 0. */
  maxRetries?: number;
}

export interface LLMResult<T> {
  object: T;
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

export class GeminiProvider implements LLMProvider {
  readonly name = "gemini";
  readonly model = GEMINI_MODEL;
  private client?: ReturnType<typeof createGoogleGenerativeAI>;

  async generateObject<T>(request: LLMRequest<T>): Promise<LLMResult<T>> {
    // Created on first use so importing this module never needs the key.
    this.client ??= createGoogleGenerativeAI({ apiKey: process.env.GOOGLE_GEMINI_API_KEY });
    const signals = [request.signal, request.timeoutMs ? AbortSignal.timeout(request.timeoutMs) : undefined];
    const active = signals.filter((s): s is AbortSignal => Boolean(s));

    const started = performance.now();
    try {
      const result = await generateObject({
        model: this.client(this.model),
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
        maxRetries: request.maxRetries,
        abortSignal: active.length ? AbortSignal.any(active) : undefined,
      });
      return {
        object: result.object as T,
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
      throw error;
    }
  }
}

let cached: LLMProvider | undefined;

/** The provider for this process, chosen by LLM_PROVIDER (default: gemini). */
export function getLLMProvider(): LLMProvider {
  if (cached) return cached;
  const name = process.env.LLM_PROVIDER || "gemini";
  switch (name) {
    case "gemini":
      return (cached = new GeminiProvider());
    default:
      throw new Error(`Unknown LLM_PROVIDER "${name}".`);
  }
}
