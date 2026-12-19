"use client";

import { useEffect } from "react";
import type { LegacyPhase } from "@/lib/interview/machine";

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

/**
 * Repeating two-tone alert (every 500 ms) while `shouldPlay` is true.
 * The effect restarts when `restartKey` or the phase changes, and reads `shouldPlay`
 * at that moment; the browser-activity alert relies on this (key: isFlagged, play: showWarning).
 */
export function useWarningChime(shouldPlay: boolean, restartKey: boolean, phase: LegacyPhase) {
  useEffect(() => {
    if (!shouldPlay || phase === "completed" || phase === "error") return;

    let audioCtx: AudioContext | null = null;
    let osc: OscillatorNode | null = null;
    let gainNode: GainNode | null = null;
    let active = true;
    let timeoutId: ReturnType<typeof setTimeout>;

    try {
      audioCtx = new (window.AudioContext || (window as AudioWindow).webkitAudioContext!)();
    } catch (e) {
      console.warn("Web Audio API not supported", e);
      return;
    }

    const playChime = () => {
      if (!active || !audioCtx) return;

      osc = audioCtx.createOscillator();
      gainNode = audioCtx.createGain();

      // Two-tone dissonant alert: 400 Hz ramping to 600 Hz, quiet envelope.
      osc.type = "square";
      osc.frequency.setValueAtTime(400, audioCtx.currentTime);
      osc.frequency.linearRampToValueAtTime(600, audioCtx.currentTime + 0.1);

      gainNode.gain.setValueAtTime(0, audioCtx.currentTime);
      gainNode.gain.linearRampToValueAtTime(0.1, audioCtx.currentTime + 0.05);
      gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.3);

      osc.connect(gainNode);
      gainNode.connect(audioCtx.destination);

      osc.start();
      osc.stop(audioCtx.currentTime + 0.35);

      timeoutId = setTimeout(playChime, 500);
    };

    if (audioCtx.state === "suspended") {
      audioCtx.resume().then(playChime);
    } else {
      playChime();
    }

    return () => {
      active = false;
      clearTimeout(timeoutId);
      if (osc) {
        try {
          osc.stop();
        } catch { }
      }
      if (audioCtx) {
        audioCtx.close();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restartKey, phase]);
}
