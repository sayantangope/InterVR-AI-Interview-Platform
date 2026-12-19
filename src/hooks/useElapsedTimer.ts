"use client";

import { useEffect, useState } from "react";
import { timerRunning, type Phase } from "@/lib/interview/machine";

/** Seconds spent speaking, listening or recording; the clock pauses while grading. */
export function useElapsedTimer(phase: Phase): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!timerRunning(phase)) return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [phase]);
  return seconds;
}
