"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import useVideoAntiCheat from "@/hooks/useVideoAntiCheat";
import useBrowserAntiCheat from "@/hooks/useBrowserAntiCheat";
import { useWarningChime } from "@/hooks/useWarningChime";
import type { LegacyPhase } from "@/lib/interview/machine";

const isInactive = (phase: LegacyPhase) =>
  phase === "loading" || phase === "ready" || phase === "completed" || phase === "error";

/**
 * Proctoring signals for the room: webcam gaze/pose (useVideoAntiCheat), tab/paste/blur
 * events (useBrowserAntiCheat), their alert chimes, and the periodic reports to the server.
 */
export function useIntegrityReporting(phase: LegacyPhase, sessionId: string) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [webcamEnabled, setWebcamEnabled] = useState(false);
  const lastFlushedEventIndexRef = useRef(0);

  const antiCheatStatus = useVideoAntiCheat(
    videoRef,
    webcamEnabled && phase !== "completed" && phase !== "error",
  );
  const browserAntiCheat = useBrowserAntiCheat(!isInactive(phase));

  const eventsRef = useRef(browserAntiCheat.events);
  useEffect(() => {
    eventsRef.current = browserAntiCheat.events;
  });

  const startWebcam = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
      setWebcamEnabled(true);
    } catch (err) {
      console.warn("Could not start webcam for anti-cheat:", err);
    }
  }, []);

  // Periodic reporting of the flagged pose
  useEffect(() => {
    if (isInactive(phase)) return;

    const interval = setInterval(() => {
      if (antiCheatStatus.isFlagged && sessionId) {
        api(`/sessions/${sessionId}/integrity-events`, {
          method: "POST",
          json: {
            // The server re-checks the thresholds; the client's own flag is not sent.
            events: [
              {
                type: "gaze",
                timestamp: Date.now(),
                yaw: antiCheatStatus.yaw,
                pitch: antiCheatStatus.pitch,
                gazeX: antiCheatStatus.gazeX,
                gazeY: antiCheatStatus.gazeY,
              },
            ],
          },
        }).catch((err) =>
          console.error("Failed to report anti-cheat event", err),
        );
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [antiCheatStatus, phase, sessionId]);

  // Periodic flush of browser events; only marked as sent once the server stored them
  useEffect(() => {
    if (isInactive(phase)) return;

    const interval = setInterval(async () => {
      const allEvents = browserAntiCheat.events;
      const newEvents = allEvents.slice(lastFlushedEventIndexRef.current);
      if (newEvents.length === 0 || !sessionId) return;

      try {
        await api(`/sessions/${sessionId}/integrity-events`, { method: "POST", json: { events: newEvents } });
        lastFlushedEventIndexRef.current = allEvents.length;
      } catch (err) {
        console.error("[BrowserAntiCheat] Flush failed:", err);
      }
    }, 10_000);

    return () => clearInterval(interval);
  }, [browserAntiCheat, phase, sessionId]);

  useWarningChime(browserAntiCheat.showWarning, browserAntiCheat.isFlagged, phase);
  useWarningChime(antiCheatStatus.isFlagged, antiCheatStatus.isFlagged, phase);

  /**
   * Send any events not flushed yet. The server builds the integrity summary from
   * stored events, so the report must not be requested before this finishes.
   */
  const flushPending = useCallback(async () => {
    const all = eventsRef.current;
    const pending = all.slice(lastFlushedEventIndexRef.current);
    if (pending.length === 0) return;
    await api(`/sessions/${sessionId}/integrity-events`, { method: "POST", json: { events: pending } })
      .then(() => {
        lastFlushedEventIndexRef.current = all.length;
      })
      .catch(() => {});
  }, [sessionId]);

  return { videoRef, webcamEnabled, startWebcam, antiCheatStatus, browserAntiCheat, flushPending };
}
