import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export interface Storage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
  /** Removes every file the user owns (account deletion). */
  removeUserFiles(userId: string): Promise<void>;
}

const RESUME_KEY = /^resumes\/(user_[A-Za-z0-9]+)\/[0-9a-f-]{36}\.pdf$/;

/** The server alone picks storage keys: resumes/<userId>/<uuid>.pdf */
export function newResumeKey(userId: string): string {
  if (!/^user_[A-Za-z0-9]+$/.test(userId)) throw new Error("Invalid user id");
  return `resumes/${userId}/${randomUUID()}.pdf`;
}

/** True only for a well-formed resume key that belongs to `userId`. */
export function isResumeKeyOwnedBy(key: unknown, userId: string): boolean {
  if (typeof key !== "string") return false;
  const m = RESUME_KEY.exec(key);
  return m !== null && m[1] === userId;
}

/** Local-disk driver for development (STORAGE_DRIVER=local). S3 replaces it in Phase 0 step 4. */
export function makeLocalStorage(rootDir: string): Storage {
  const root = path.resolve(rootDir);

  function resolveKey(key: string): string {
    if (!RESUME_KEY.test(key)) throw new Error("Invalid storage key");
    const full = path.resolve(root, key);
    if (!full.startsWith(root + path.sep)) throw new Error("Invalid storage key");
    return full;
  }

  return {
    async put(key, data) {
      const file = resolveKey(key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, data);
    },
    async get(key) {
      return readFile(resolveKey(key));
    },
    async remove(key) {
      await rm(resolveKey(key), { force: true });
    },
    async removeUserFiles(userId) {
      if (!/^user_[A-Za-z0-9]+$/.test(userId)) throw new Error("Invalid user id");
      await rm(path.resolve(root, "resumes", userId), { recursive: true, force: true });
    },
  };
}
