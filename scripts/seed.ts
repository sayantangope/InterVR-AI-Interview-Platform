import { pathToFileURL } from "node:url";
import { InterviewSession, Profile, Report } from "../src/models";

export const DEMO_USER_ID = "user_demo_seed";

/** Demo data for local development. Safe to run repeatedly (fixed keys, upserts). */
export async function seed(): Promise<{ sessionId: string; reportId: string }> {
  await Profile.updateOne(
    { userId: DEMO_USER_ID },
    {
      $set: {
        email: "demo@example.com",
        name: "Demo Candidate",
        fullName: "Demo Candidate",
        institutionName: "Demo Institute of Technology",
        yearOfStudy: "Final year",
        cgpa: 8.5,
        country: "India",
        state: "West Bengal",
        techStack: "Full-stack (React, Node.js)",
        onboardingCompleted: true,
      },
      $setOnInsert: { plan: "free", credits: 3 },
    },
    { upsert: true },
  );

  const completedAt = new Date("2026-12-01T10:30:00Z");
  const grading = {
    accuracy: 8,
    depth: 7,
    communication: 8,
    confidence: 7,
    overall: 8,
    feedback: "Clear explanation with a good example; mention trade-offs next time.",
    needsFollowup: false,
    model: "seed",
    promptVersion: "seed-v1",
  };
  const session = await InterviewSession.findOneAndUpdate(
    { userId: DEMO_USER_ID, topic: "React, JavaScript (demo)" },
    {
      $setOnInsert: {
        userId: DEMO_USER_ID,
        topic: "React, JavaScript (demo)",
        difficulty: "Medium",
        duration: "Short (15m)",
        tone: "Friendly",
        interviewer: "male",
        status: "completed",
        startedAt: new Date("2026-12-01T10:15:00Z"),
        completedAt,
        questions: [
          {
            position: 0,
            text: "Explain how the virtual DOM works in React.",
            expectedOutline: "Diffing, reconciliation, batching updates.",
            difficulty: "easy",
            category: "conceptual",
            attempts: [
              {
                attempt: 1,
                transcript: "React keeps a lightweight copy of the DOM and diffs it on each render.",
                durationMs: 42_000,
                idempotencyKey: "seed-q0-a1",
                grading,
              },
            ],
          },
          {
            position: 1,
            text: "What is the difference between useMemo and useCallback?",
            expectedOutline: "Memoized value vs memoized function; referential equality.",
            difficulty: "medium",
            category: "practical",
            attempts: [
              {
                attempt: 1,
                transcript: "useMemo caches a computed value, useCallback caches a function.",
                durationMs: 30_000,
                idempotencyKey: "seed-q1-a1",
                grading: { ...grading, overall: 7, depth: 6 },
              },
            ],
          },
        ],
      },
    },
    { upsert: true, returnDocument: "after" },
  );

  const report = await Report.findOneAndUpdate(
    { sessionId: session._id },
    {
      $setOnInsert: {
        sessionId: session._id,
        userId: DEMO_USER_ID,
        overallScore: 76,
        recommendation: "Hire",
        summary: "Solid fundamentals with clear communication; depth can improve.",
        strengths: ["Clear explanations", "Good use of examples"],
        areasToImprove: ["Discuss trade-offs", "Go deeper on performance"],
        trustScore: 95,
        integritySummary: { tabSwitches: 0, blurs: 1, pastes: 0, gazeFlags: 0, flagged: false },
        durationMinutes: 15,
        questionsAnswered: 2,
      },
    },
    { upsert: true, returnDocument: "after" },
  );

  return { sessionId: String(session._id), reportId: String(report._id) };
}

async function main() {
  const { connectDb, disconnectDb } = await import("../src/lib/db");
  await connectDb();
  const ids = await seed();
  console.info("Seeded demo data:", ids);
  await disconnectDb();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("seed failed:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
