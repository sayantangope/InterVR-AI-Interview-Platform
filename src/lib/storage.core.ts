import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/** Presigned URLs live at most 5 minutes (CLAUDE.md / PRD section 3). */
export const PRESIGN_EXPIRY_SECONDS = 300;

export interface PresignedPut {
  url: string;
  /** Headers the browser must send with the PUT, exactly as given. */
  headers: Record<string, string>;
}

export interface Storage {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
  /** Removes every file the user owns (account deletion). */
  removeUserFiles(userId: string): Promise<void>;
  /**
   * Short-lived URL the browser can PUT a file to directly. Content type and
   * length are signed, so the store rejects anything else. Returns null when
   * the driver has no direct upload (local); the app's own PUT route is used.
   */
  presignPut(key: string, contentType: string, contentLength: number): Promise<PresignedPut | null>;
  /** Short-lived URL to download a file. Null when the driver has none (local). */
  presignGet(key: string): Promise<string | null>;
}

// A user id is a Cognito `sub` (a UUID: letters, digits, hyphens). No dots or slashes, so it is path-safe.
const RESUME_KEY = /^resumes\/([A-Za-z0-9_-]+)\/[0-9a-f-]{36}\.pdf$/;
const USER_ID = /^[A-Za-z0-9_-]+$/;

/** The server alone picks storage keys: resumes/<userId>/<uuid>.pdf */
export function newResumeKey(userId: string): string {
  if (!USER_ID.test(userId)) throw new Error("Invalid user id");
  return `resumes/${userId}/${randomUUID()}.pdf`;
}

/** True only for a well-formed resume key that belongs to `userId`. */
export function isResumeKeyOwnedBy(key: unknown, userId: string): boolean {
  if (typeof key !== "string") return false;
  const m = RESUME_KEY.exec(key);
  return m !== null && m[1] === userId;
}

/** Local-disk driver for development (STORAGE_DRIVER=local). */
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
      if (!USER_ID.test(userId)) throw new Error("Invalid user id");
      await rm(path.resolve(root, "resumes", userId), { recursive: true, force: true });
    },
    async presignPut() {
      return null;
    },
    async presignGet() {
      return null;
    },
  };
}

type Presign = (client: S3Client, command: PutObjectCommand | GetObjectCommand, opts: Parameters<typeof getSignedUrl>[2]) => Promise<string>;

/**
 * Amazon S3 driver (STORAGE_DRIVER=s3). The client comes from the default
 * credential chain, so IAM roles work in AWS and a named profile works locally.
 * `presign` is injectable for tests.
 */
export function makeS3Storage(opts: { bucket: string; client: S3Client; presign?: Presign }): Storage {
  const { bucket, client } = opts;
  const presign: Presign = opts.presign ?? ((c, cmd, o) => getSignedUrl(c, cmd, o));

  function checked(key: string): string {
    if (!RESUME_KEY.test(key)) throw new Error("Invalid storage key");
    return key;
  }

  return {
    async put(key, data) {
      await client.send(
        new PutObjectCommand({ Bucket: bucket, Key: checked(key), Body: data, ContentType: "application/pdf" }),
      );
    },
    async get(key) {
      const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: checked(key) }));
      if (!res.Body) throw new Error("Empty storage object");
      return Buffer.from(await res.Body.transformToByteArray());
    },
    async remove(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: checked(key) }));
    },
    async removeUserFiles(userId) {
      if (!USER_ID.test(userId)) throw new Error("Invalid user id");
      const prefix = `resumes/${userId}/`;
      let token: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
        );
        const keys = (page.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
        if (keys.length > 0) {
          await client.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: keys, Quiet: true } }));
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
    },
    async presignPut(key, contentType, contentLength) {
      const url = await presign(
        client,
        new PutObjectCommand({
          Bucket: bucket,
          Key: checked(key),
          ContentType: contentType,
          ContentLength: contentLength,
        }),
        { expiresIn: PRESIGN_EXPIRY_SECONDS, signableHeaders: new Set(["content-type", "content-length"]) },
      );
      return { url, headers: { "Content-Type": contentType } };
    },
    async presignGet(key) {
      return presign(client, new GetObjectCommand({ Bucket: bucket, Key: checked(key) }), {
        expiresIn: PRESIGN_EXPIRY_SECONDS,
      });
    },
  };
}
