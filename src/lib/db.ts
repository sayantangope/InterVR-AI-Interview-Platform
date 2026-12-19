import "server-only";
import mongoose from "mongoose";
import { getEnv } from "@/lib/env";

mongoose.set("strictQuery", true);
// Treat any `$`-operator inside a filter value as a literal (NoSQL injection guard).
mongoose.set("sanitizeFilter", true);
// Indexes are created by `pnpm db:indexes`, never implicitly at runtime.
mongoose.set("autoIndex", false);

interface Cache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

// One cached connection per serverless instance (survives dev hot reloads).
const globalCache = globalThis as unknown as { __mongooseCache?: Cache };
const cache: Cache = (globalCache.__mongooseCache ??= { conn: null, promise: null });

export async function connectDb(): Promise<typeof mongoose> {
  if (cache.conn) return cache.conn;
  const { MONGODB_URI: uri, MONGODB_DB: dbName, MONGODB_MAX_POOL_SIZE: maxPoolSize } = getEnv();
  cache.promise ??= mongoose.connect(uri, {
    dbName,
    maxPoolSize,
    serverSelectionTimeoutMS: 10_000,
  });
  try {
    cache.conn = await cache.promise;
  } catch (error) {
    cache.promise = null; // allow a retry on the next call
    throw error;
  }
  return cache.conn;
}

export async function disconnectDb(): Promise<void> {
  if (!cache.conn) return;
  await cache.conn.disconnect();
  cache.conn = null;
  cache.promise = null;
}
