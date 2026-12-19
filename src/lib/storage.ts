import "server-only";
import { S3Client } from "@aws-sdk/client-s3";
import { makeLocalStorage, makeS3Storage, type Storage } from "./storage.core";

export type { PresignedPut, Storage } from "./storage.core";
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
  if (driver === "s3") {
    const bucket = process.env.S3_BUCKET;
    if (!bucket) throw new Error('STORAGE_DRIVER=s3 needs S3_BUCKET to be set');
    instance = makeS3Storage({
      bucket,
      client: new S3Client({ region: process.env.AWS_REGION || "ap-south-1" }),
    });
    return instance;
  }
  throw new Error(`Unknown STORAGE_DRIVER "${driver}" (use "local" or "s3")`);
}
