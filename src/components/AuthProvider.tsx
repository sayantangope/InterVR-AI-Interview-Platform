"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api-client";

interface SessionUser {
  name: string | null;
  email: string | null;
}
interface AuthContextValue {
  userId: string | null;
  user: SessionUser | null;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({ userId: null, user: null, signOut: async () => {} });

/**
 * The signed-in person, for client components. The server layout reads the verified
 * session cookie and passes the id in, so there is no flash of "signed out". The
 * display name loads afterwards from /api/v1/me/session.
 */
export function AuthProvider({ initialUserId, children }: { initialUserId: string | null; children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);

  useEffect(() => {
    if (!initialUserId) return;
    let cancelled = false;
    api<SessionUser>("/me/session")
      .then((u) => !cancelled && setUser({ name: u.name, email: u.email }))
      .catch(() => {}); // the navbar just shows a generic initial
    return () => {
      cancelled = true;
    };
  }, [initialUserId]);

  const signOut = useCallback(async () => {
    await api("/auth/logout", { method: "POST", json: {} }).catch(() => {}); // cookies are cleared either way
    window.location.assign("/"); // a full load drops every bit of signed-in state
  }, []);

  const value = useMemo(() => ({ userId: initialUserId, user: initialUserId ? user : null, signOut }), [initialUserId, user, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const { userId, signOut } = useContext(AuthContext);
  return { userId, isSignedIn: Boolean(userId), signOut };
};
export const useSessionUser = () => useContext(AuthContext).user;
