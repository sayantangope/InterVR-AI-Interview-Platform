import "server-only";
import { makeLocalStorage, type Storage } from "./storage.core";

export type { Storage };
export { isResumeKeyOwnedBy, newResumeKey } from "./storage.core";

let instance: Storage | undefined;

/** Server-only file storage. The browser never reads or writes it directly. */
export function getStorage(): Storage {
  if (instance) return instance;
  const driver = process.env.STORAGE_DRIVER || "local";
  if (driver === "local") {
    instance = makeLocalStorage(process.env.LOCAL_UPLOAD_DIR || ".local-uploads");
    return instance;
  }
  throw new Error(`STORAGE_DRIVER "${driver}" is not available yet (S3 arrives in Phase 0 step 4)`);
}
