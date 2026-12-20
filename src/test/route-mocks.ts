import { mock } from "node:test";
import mongoose from "mongoose";

// @types/node 20 predates `options.exports` (the non-deprecated form on Node 22+).
function stub(specifier: string, exports: Record<string, unknown>) {
  mock.module(specifier, { exports } as unknown as Parameters<typeof mock.module>[1]);
}

/**
 * Route-test harness. Call once at the top of a test file, BEFORE importing
 * any route (use dynamic import). It stubs the pieces that need a real
 * deployment: `server-only`, the session (signInAs) and connectDb()
 * (the in-memory database from src/test/mongo.ts is already connected).
 */
export function mockRouteEnv() {
  const state = { userId: null as string | null };
  stub("server-only", { default: {} });
  // The Cognito session: tests sign in with signInAs(); the profile is created from a fixed identity.
  stub("@/lib/auth/session", {
    getSessionUserId: async () => state.userId,
    getSessionAccessToken: async () => (state.userId ? `h.${Buffer.from(JSON.stringify({ sub: state.userId })).toString("base64url")}.s` : null),
    getSessionUserInfo: async () => (state.userId ? { email: "test@example.com", name: "Test User" } : {}),
  });
  stub("@/lib/db", { connectDb: async () => mongoose });
  return {
    signInAs(userId: string | null) {
      state.userId = userId;
    },
  };
}

/**
 * Stubs the Vercel AI SDK so route tests never call a real model. Set the next
 * reply with `respondWith(...)`, or `fail()` to simulate a provider error.
 * Like the real generateObject, the reply is validated against the route's
 * Zod schema (transforms and clamping included) and a bad reply throws the
 * SDK's NoObjectGeneratedError. Must run before the route under test is imported.
 */
export function mockLlm() {
  const state: {
    text: string | null;
    calls: number;
    last: { system?: string; prompt?: string; files?: number } | null;
    onCall: (() => Promise<void> | void) | null;
    error: unknown;
  } = { text: "{}", calls: 0, last: null, onCall: null, error: null };

  const unusable = () => {
    const error = new Error("No object generated");
    error.name = "AI_NoObjectGeneratedError";
    return error;
  };

  stub("ai", {
    generateObject: async (args: {
      schema: { safeParse: (v: unknown) => { success: boolean; data?: unknown } };
      system?: string;
      prompt?: string;
      messages?: { content: unknown[] }[];
    }) => {
      state.calls++;
      await state.onCall?.();
      state.last = {
        system: args.system,
        prompt: args.prompt ?? JSON.stringify(args.messages?.[0]?.content.filter((c) => (c as { type: string }).type === "text")),
        files: args.messages?.[0]?.content.filter((c) => (c as { type: string }).type === "file").length,
      };
      if (state.text === null) throw state.error ?? new Error("provider down");
      let raw: unknown;
      try {
        raw = JSON.parse(state.text);
      } catch {
        throw unusable();
      }
      const parsed = args.schema.safeParse(raw);
      if (!parsed.success) throw unusable();
      return { object: parsed.data, usage: { inputTokens: 1, outputTokens: 1 } };
    },
  });
  stub("@ai-sdk/google", { createGoogleGenerativeAI: () => () => ({}) });
  return {
    respondWith(value: unknown) {
      state.text = typeof value === "string" ? value : JSON.stringify(value);
    },
    /** Make the next model calls throw `error` (default: a generic "provider down"). */
    fail(error?: unknown) {
      state.text = null;
      state.error = error ?? null;
    },
    calls: () => state.calls,
    /** Run `fn` inside the next model calls (e.g. to read the database mid-request). Pass null to clear. */
    onCall(fn: (() => Promise<void> | void) | null) {
      state.onCall = fn;
    },
    /** The system/prompt text the route last sent to the model. */
    lastRequest: () => state.last,
  };
}
