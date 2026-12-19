import { z } from "zod";

/** The slice of Clerk's backend client we use (injected so it can be tested). */
export interface ClerkUsersApi {
  getUser(userId: string): Promise<{ username: string | null; passwordEnabled: boolean }>;
  verifyPassword(params: { userId: string; password: string }): Promise<{ verified: boolean }>;
  updateUser(
    userId: string,
    params: {
      username?: string;
      password?: string;
      firstName?: string;
      lastName?: string;
      signOutOfOtherSessions?: boolean;
    },
  ): Promise<{ username: string | null; passwordEnabled: boolean }>;
}

export const accountUpdateSchema = z
  .strictObject({
    name: z.string().trim().min(2, "Name is required").max(200).optional(),
    username: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{4,64}$/, "Username must be 4-64 letters, numbers, _ or -")
      .optional(),
    currentPassword: z.string().max(128).optional(),
    newPassword: z.string().min(8, "Password must be at least 8 characters").max(128).optional(),
  })
  .refine((v) => v.name !== undefined || v.username !== undefined || v.newPassword !== undefined, {
    message: "Nothing to update",
  });
export type AccountUpdate = z.infer<typeof accountUpdateSchema>;

export class AccountError extends Error {
  constructor(
    public readonly status: 400 | 403,
    message: string,
  ) {
    super(message);
    this.name = "AccountError";
  }
}

/**
 * Updates username and/or password straight through Clerk's backend API (we
 * replace Clerk's "Manage account" UI). Changing an existing password needs the
 * current one; setting a first password (Google-only accounts) does not.
 */
export async function updateAccount(users: ClerkUsersApi, userId: string, input: AccountUpdate) {
  const params: Parameters<ClerkUsersApi["updateUser"]>[1] = {};

  if (input.newPassword !== undefined) {
    const current = await users.getUser(userId);
    if (current.passwordEnabled) {
      if (!input.currentPassword) throw new AccountError(400, "Enter your current password.");
      const { verified } = await users.verifyPassword({ userId, password: input.currentPassword });
      if (!verified) throw new AccountError(403, "Your current password is incorrect.");
    }
    params.password = input.newPassword;
    params.signOutOfOtherSessions = true; // other devices must sign in again
  }
  if (input.username !== undefined) params.username = input.username;
  if (input.name !== undefined) {
    const [first, ...rest] = input.name.split(/\s+/);
    params.firstName = first;
    params.lastName = rest.join(" ");
  }

  const updated = await users.updateUser(userId, params);
  return { username: updated.username, passwordEnabled: updated.passwordEnabled };
}
