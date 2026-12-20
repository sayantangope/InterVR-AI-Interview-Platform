import { Types } from "mongoose";

/** Validate and cast a client-supplied document ID. Throws on anything else. */
export function toObjectId(value: unknown): Types.ObjectId {
  if (typeof value === "string" && /^[a-f\d]{24}$/i.test(value)) {
    return new Types.ObjectId(value);
  }
  throw new InvalidIdError();
}

export class InvalidIdError extends Error {
  constructor() {
    super("Invalid document id");
    this.name = "InvalidIdError";
  }
}

/** userId is the Cognito `sub` from the verified session; reject anything that isn't a plain string. */
export function assertUserId(userId: unknown): string {
  if (typeof userId !== "string" || !userId) throw new Error("userId is required");
  return userId;
}

/** True for MongoDB's E11000 duplicate-key error (a unique index was hit). */
export function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === 11000;
}
