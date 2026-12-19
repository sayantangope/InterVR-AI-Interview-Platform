"use client";

import { useEffect, useRef } from "react";
import { useAuth } from "@clerk/nextjs";
import posthog from "posthog-js";
import { setAnalyticsSink } from "@/lib/analytics";
import { publicEnv } from "@/lib/public-env";

/**
 * Funnel analytics (signup -> first interview -> report). Off unless
 * NEXT_PUBLIC_POSTHOG_KEY is set. Privacy by construction: no cookies or local
 * storage (memory persistence), no autocapture, no page views (URLs can carry
 * topics), no session replay, no surveys, and the person is the Clerk user id
 * only, never a name or email. Requests go through our own /ingest path.
 */
export function AnalyticsProvider() {
  const { userId, isLoaded } = useAuth();
  const ready = useRef(false);

  useEffect(() => {
    const key = publicEnv.posthogKey;
    if (!key || ready.current) return;
    posthog.init(key, {
      api_host: "/ingest",
      ui_host: publicEnv.posthogHost,
      persistence: "memory",
      person_profiles: "identified_only",
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      capture_dead_clicks: false,
      capture_heatmaps: false,
      capture_exceptions: false, // errors go to Sentry
      disable_session_recording: true,
      disable_surveys: true,
      respect_dnt: true,
    });
    ready.current = true;
    setAnalyticsSink((event, props) => posthog.capture(event, props));
    return () => setAnalyticsSink(null);
  }, []);

  useEffect(() => {
    if (!ready.current || !isLoaded) return;
    if (userId) posthog.identify(userId);
    else posthog.reset();
  }, [userId, isLoaded]);

  return null;
}
