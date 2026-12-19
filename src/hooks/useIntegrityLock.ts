"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LegacyPhase } from "@/lib/interview/machine";

export const MAX_VIOLATIONS = 1; // Terminates immediately on the 1st violation

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void>;
  mozRequestFullScreen?: () => Promise<void>;
  msRequestFullscreen?: () => Promise<void>;
};
type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element;
  mozFullScreenElement?: Element;
  msFullscreenElement?: Element;
};

const isInactive = (phase: LegacyPhase) =>
  phase === "loading" || phase === "ready" || phase === "completed" || phase === "error";

/**
 * Fullscreen lock: leaving fullscreen or hiding the tab is a violation; the first one
 * ends the interview and returns to the dashboard after 4 s.
 */
export function useIntegrityLock(phase: LegacyPhase, cancelSpeech: () => void) {
  const router = useRouter();
  const [violationCount, setViolationCount] = useState(0);
  const [showViolationOverlay, setShowViolationOverlay] = useState(false);
  const [isInterviewTerminated, setIsInterviewTerminated] = useState(false);
  const countRef = useRef(0);
  const cancelRef = useRef(cancelSpeech);
  useEffect(() => {
    cancelRef.current = cancelSpeech;
  });

  const enterFullscreen = useCallback(async () => {
    try {
      const el = document.documentElement as FullscreenElement;
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      else if (el.mozRequestFullScreen) await el.mozRequestFullScreen();
      else if (el.msRequestFullscreen) await el.msRequestFullscreen();
    } catch (err) {
      console.warn("[Fullscreen] Could not enter fullscreen:", err);
    }
  }, []);

  const isFullscreen = useCallback(() => {
    return !!(
      document.fullscreenElement ||
      (document as FullscreenDocument).webkitFullscreenElement ||
      (document as FullscreenDocument).mozFullScreenElement ||
      (document as FullscreenDocument).msFullscreenElement
    );
  }, []);

  const handleViolation = useCallback(() => {
    if (isInactive(phase)) return;

    // Instantly stop the AI interviewer's voice if they are currently speaking
    try {
      cancelRef.current();
    } catch { /* noop */ }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    const newCount = countRef.current + 1;
    countRef.current = newCount;
    setViolationCount(newCount);
    if (newCount >= MAX_VIOLATIONS) {
      setIsInterviewTerminated(true);
      setShowViolationOverlay(true);
      setTimeout(() => {
        router.push("/dashboard");
      }, 4000);
    } else {
      setShowViolationOverlay(true);
    }
  }, [phase, router]);

  const handleResumeAfterViolation = useCallback(async () => {
    await enterFullscreen();
    setShowViolationOverlay(false);
  }, [enterFullscreen]);

  // Fullscreen lock & violation detection
  useEffect(() => {
    if (isInactive(phase) || isInterviewTerminated) return;

    const handleFullscreenChange = () => {
      if (!isFullscreen() && !showViolationOverlay) {
        handleViolation();
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden && !showViolationOverlay) {
        handleViolation();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const isCtrl = e.ctrlKey || e.metaKey;
      if (isCtrl && (e.key === "t" || e.key === "T")) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (isCtrl && (e.key === "w" || e.key === "W")) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (e.key === "Tab" && isCtrl) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (e.key === "F11") {
        e.preventDefault();
      }
      if (e.key === "Escape" && isFullscreen()) {
        e.preventDefault();
      }
    };

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange);
    document.addEventListener("mozfullscreenchange", handleFullscreenChange);
    document.addEventListener("MSFullscreenChange", handleFullscreenChange);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    document.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange);
      document.removeEventListener("mozfullscreenchange", handleFullscreenChange);
      document.removeEventListener("MSFullscreenChange", handleFullscreenChange);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [phase, isInterviewTerminated, showViolationOverlay, isFullscreen, handleViolation]);

  return {
    violationCount,
    showViolationOverlay,
    isInterviewTerminated,
    enterFullscreen,
    handleResumeAfterViolation,
  };
}
