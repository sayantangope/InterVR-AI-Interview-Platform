import { pathToFileURL } from "node:url";
import {
  Consent,
  IntegrityEvent,
  InterviewSession,
  Profile,
  Report,
  Resume,
  UsageLedger,
} from "../src/models";

const INTEGRITY_TTL_SECONDS = 180 * 24 * 60 * 60;

/** Create every index from PRD section 4. Safe to run repeatedly. */
export async function ensureIndexes(): Promise<void> {
  await Profile.collection.createIndex({ userId: 1 }, { unique: true, name: "userId_unique" });

  await Resume.collection.createIndex({ userId: 1, isActive: 1 }, { name: "userId_isActive" });

  await InterviewSession.collection.createIndex(
    { userId: 1, createdAt: -1 },
    { name: "userId_createdAt" },
  );
  // Progress dashboard: a user's newest completed sessions (trends and weak areas).
  await InterviewSession.collection.createIndex(
    { userId: 1, status: 1, completedAt: -1 },
    { name: "userId_status_completedAt" },
  );
  await InterviewSession.collection.createIndex(
    { orgId: 1, status: 1, createdAt: -1 },
    { name: "orgId_status_createdAt" },
  );
  await InterviewSession.collection.createIndex(
    { _id: 1, "questions.attempts.idempotencyKey": 1 },
    { name: "id_idempotencyKey" },
  );

  // One report per session (P7).
  await Report.collection.createIndex({ sessionId: 1 }, { unique: true, name: "sessionId_unique" });
  await Report.collection.createIndex({ userId: 1, createdAt: -1 }, { name: "userId_createdAt" });

  await IntegrityEvent.collection.createIndex(
    { sessionId: 1, serverTs: 1 },
    { name: "sessionId_serverTs" },
  );
  await IntegrityEvent.collection.createIndex(
    { serverTs: 1 },
    { expireAfterSeconds: INTEGRITY_TTL_SECONDS, name: "serverTs_ttl" },
  );

  await UsageLedger.collection.createIndex({ userId: 1, createdAt: -1 }, { name: "userId_createdAt" });
  // Monthly interview quota: count one user's `interview` rows since the start of the month.
  await UsageLedger.collection.createIndex(
    { userId: 1, kind: 1, createdAt: -1 },
    { name: "userId_kind_createdAt" },
  );

  // Consent: a user's newest acceptance of each kind.
  await Consent.collection.createIndex({ userId: 1, kind: 1, acceptedAt: -1 }, { name: "userId_kind_acceptedAt" });
}

async function main() {
  // Imported lazily: db.ts is server-only and tests import ensureIndexes() directly.
  const { connectDb, disconnectDb } = await import("../src/lib/db");
  const mongoose = await connectDb();
  await ensureIndexes();
  console.info(`Indexes ensured on database "${mongoose.connection.name}".`);
  await disconnectDb();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error("create-indexes failed:", error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
