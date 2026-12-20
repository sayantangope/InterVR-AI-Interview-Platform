import "server-only";
import { getCognito } from "@/lib/auth/cognito";
import { getSessionAccessToken } from "@/lib/auth/session";
import { AppError, unauthenticated } from "@/lib/errors";
import { getStorage } from "@/lib/storage";
import { updateProfile } from "../profile-resume/service";
import { AccountError, updateAccount as updateCognitoAccount } from "./account";
import { deleteAccount } from "./delete-account";
import { deleteAllUserData } from "./delete-user-data";
import { exportAllUserData, type AccountInfo } from "./export-user-data";
import type { AccountUpdate } from "./schemas";

export { deleteAllUserData };

/** The caller's data as one JSON-able object (GET /me/export). */
export async function exportMyData(userId: string) {
  return exportAllUserData(userId, {
    getAccount: async (id): Promise<AccountInfo | null> => {
      const user = await getCognito().adminGetUser(id); // the Cognito username of an account is its `sub`
      return user
        ? { email: user.email ?? null, name: user.name ?? null, createdAt: user.createdAt?.toISOString() ?? null }
        : null;
    },
  });
}

/** Changes the caller's name and/or password (our own "account" form). */
export async function updateAccount(userId: string, input: AccountUpdate) {
  const accessToken = await getSessionAccessToken();
  if (!accessToken) throw unauthenticated();
  try {
    const result = await updateCognitoAccount(getCognito(), accessToken, input);
    // Keep our own profile's display name in step with Cognito's.
    if (input.name !== undefined) await updateProfile(userId, { fullName: input.name });
    return result;
  } catch (err) {
    if (err instanceof AccountError) throw new AppError(err.status, "account_error", err.message);
    throw err;
  }
}

/**
 * Erases the caller's account: every document, every stored file, then the
 * Cognito user (DELETE /me). Safe to repeat after a failure.
 */
export async function deleteMyAccount(userId: string): Promise<void> {
  await deleteAccount(userId, {
    deleteData: deleteAllUserData,
    removeFiles: (id) => getStorage().removeUserFiles(id),
    deleteSignIn: (id) => getCognito().adminDeleteUser(id), // already-gone counts as done
  });
}
