"use client";

import { useEffect, useMemo, useState } from "react";
import { preloadInterviewer } from "@/lib/interviewer/preload";
import { normalizeInterviewer, type InterviewerId } from "@/lib/interviewer/profiles";
import { useInterviewerSpeech, createSpeechFrame } from "@/hooks/useInterviewerSpeech";
import type { LegacyPhase } from "@/lib/interview/machine";

export type AvatarStatus = "loading" | "ready" | "error";

/** The 3D interviewer: shared speech frame, voice engine, preloading and avatar load status. */
export function useInterviewerStage(interviewerId: InterviewerId | undefined, phase: LegacyPhase, sessionId?: string) {
  // Shared mutable speech frame: API/local/browser audio writes mouth poses here,
  // the R3F avatar reads them every frame without React re-renders.
  const frameRef = useMemo(() => createSpeechFrame(), []);
  const interviewer = normalizeInterviewer(interviewerId);
  const speech = useInterviewerSpeech(frameRef, interviewer, sessionId);
  const [avatarStatus, setAvatarStatus] = useState<AvatarStatus>("loading");

  useEffect(() => { void preloadInterviewer(interviewer); }, [interviewer]);

  // Check the configured API voice without downloading a local model.
  useEffect(() => {
    if (phase === "ready") {
      window.speechSynthesis?.getVoices();
      void speech.preload();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // Stop interviewer speech if the user leaves mid-question.
  useEffect(() => {
    if (phase === "completed" || phase === "error") {
      try {
        speech.cancel();
      } catch { /* noop */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  return { frameRef, interviewer, speech, avatarStatus, setAvatarStatus };
}
