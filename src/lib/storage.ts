import "server-only";
import { S3Client } from "@aws-sdk/client-s3";
import { awsClientConfig } from "@/lib/aws-config";
import { getEnv } from "@/lib/env";
import { makeLocalStorage, makeS3Storage, type Storage } from "./storage.core";

export type { PresignedPut, Storage } from "./storage.core";
export { isResumeKeyOwnedBy, newResumeKey } from "./storage.core";

let instance: Storage | undefined;

/** Server-only file storage. The browser never reads or writes it directly. */
export function getStorage(): Storage {
  if (instance) return instance;
  const env = getEnv(); // validated: the driver is "local" or "s3", and s3 has a bucket
  if (env.STORAGE_DRIVER === "s3") {
    instance = makeS3Storage({
      bucket: env.S3_BUCKET!,
      client: new S3Client(awsClientConfig(env)),
    });
    return instance;
  }
  instance = makeLocalStorage(env.LOCAL_UPLOAD_DIR);
  return instance;
}
