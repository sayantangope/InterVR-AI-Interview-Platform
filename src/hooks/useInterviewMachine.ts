"use client";

import { useEffect, useReducer, useRef } from "react";
import {
  initialState,
  reducer,
  toLegacyPhase,
  type LegacyPhase,
  type MachineEvent,
  type MachineState,
} from "@/lib/interview/machine";

export interface InterviewMachine {
  state: MachineState;
  send: (event: MachineEvent) => void;
  /** Latest committed state, for async handlers that must not read a stale render. */
  stateRef: { readonly current: MachineState };
  /** Old phase names, used as effect dependencies so effects restart exactly when they used to. */
  legacyPhase: LegacyPhase;
}

/** The interview room's state machine (see src/lib/interview/machine.ts for the transitions). */
export function useInterviewMachine(): InterviewMachine {
  const [state, send] = useReducer(reducer, initialState);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });
  return { state, send, stateRef, legacyPhase: toLegacyPhase(state.phase) };
}
