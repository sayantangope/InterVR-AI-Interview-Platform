import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ensureIndexes } from "../../scripts/create-indexes";

let server: MongoMemoryServer | undefined;

// Same guards as src/lib/db.ts, which is server-only and so not imported here.
mongoose.set("strictQuery", true);
mongoose.set("sanitizeFilter", true);
mongoose.set("autoIndex", false);

/** Start an in-memory MongoDB, connect mongoose and create the real indexes. */
export async function startTestDb(): Promise<void> {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: "intervr_test" });
  await ensureIndexes();
}

export async function clearTestDb(): Promise<void> {
  const cols = await mongoose.connection.db!.collections();
  await Promise.all(cols.map((c) => c.deleteMany({})));
}

export async function stopTestDb(): Promise<void> {
  await mongoose.disconnect();
  await server?.stop();
}
