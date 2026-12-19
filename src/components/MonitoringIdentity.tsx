"use client";

import { useEffect } from "react";
import { useAuth } from "@clerk/nextjs";
import * as Sentry from "@sentry/nextjs";

/** Tells Sentry which Clerk user an error happened to (id only), and clears it on sign-out. */
export function MonitoringIdentity() {
  const { userId } = useAuth();
  useEffect(() => {
    Sentry.setUser(userId ? { id: userId } : null);
  }, [userId]);
  return null;
}
