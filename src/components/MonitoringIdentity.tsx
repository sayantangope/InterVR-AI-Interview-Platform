"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { useAuth } from "./AuthProvider";

/** Tells Sentry which user an error happened to (id only), and clears it on sign-out. */
export function MonitoringIdentity() {
  const { userId } = useAuth();
  useEffect(() => {
    Sentry.setUser(userId ? { id: userId } : null);
  }, [userId]);
  return null;
}
