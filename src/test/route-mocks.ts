import { mock } from "node:test";
import mongoose from "mongoose";

// @types/node 20 predates `options.exports` (the non-deprecated form on Node 22+).
function stub(specifier: string, exports: Record<string, unknown>) {
  mock.module(specifier, { exports } as unknown as Parameters<typeof mock.module>[1]);
}

/**
 * Route-test harness. Call once at the top of a test file, BEFORE importing
 * any route (use dynamic import). It stubs the pieces that need a real
 * deployment: `server-only`, Clerk's auth()/currentUser(), and connectDb()
 * (the in-memory database from src/test/mongo.ts is already connected).
 */
export function mockRouteEnv() {
  const state = { userId: null as string | null };
  const clerk = {
    passwordEnabled: false,
    passwordOk: true,
    reject: null as unknown,
    updates: [] as { userId: string; params: Record<string, unknown> }[],
    verifyCalls: 0,
  };
  stub("server-only", { default: {} });
  stub("@clerk/nextjs/server", {
    auth: async () => ({ userId: state.userId }),
    clerkClient: async () => ({
      users: {
        getUser: async () => ({ username: null, passwordEnabled: clerk.passwordEnabled }),
        verifyPassword: async () => {
          clerk.verifyCalls++;
          return { verified: clerk.passwordOk };
        },
        updateUser: async (userId: string, params: Record<string, unknown>) => {
          if (clerk.reject) throw clerk.reject;
          clerk.updates.push({ userId, params });
          return { username: (params.username as string) ?? null, passwordEnabled: Boolean(params.password) || clerk.passwordEnabled };
        },
      },
    }),
    currentUser: async () =>
      state.userId
        ? {
            id: state.userId,
            emailAddresses: [{ id: "e1", emailAddress: "test@example.com" }],
            primaryEmailAddressId: "e1",
            firstName: "Test",
            lastName: "User",
            username: null,
            imageUrl: null,
          }
        : null,
  });
  stub("@clerk/nextjs/errors", {
    isClerkAPIResponseError: (e: unknown) => Boolean((e as { clerkError?: boolean })?.clerkError),
  });
  stub("@/lib/db", { connectDb: async () => mongoose });
  return {
    signInAs(userId: string | null) {
      state.userId = userId;
    },
    clerk,
  };
}

/**
 * Stubs the Vercel AI SDK so route tests never call a real model. Set the next
 * text with `respondWith(...)`, or `fail()` to simulate a provider error.
 * Must run before the route under test is imported.
 */
export function mockLlm() {
  const state: { text: string | null; calls: number } = { text: "{}", calls: 0 };
  stub("ai", {
    generateText: async () => {
      state.calls++;
      if (state.text === null) throw new Error("provider down");
      return { text: state.text };
    },
  });
  stub("@ai-sdk/google", { createGoogleGenerativeAI: () => () => ({}) });
  return {
    respondWith(value: unknown) {
      state.text = typeof value === "string" ? value : JSON.stringify(value);
    },
    fail() {
      state.text = null;
    },
    calls: () => state.calls,
  };
}
