import type { CodeAnalysis } from "@/components/CodeSandbox";
import type { InterviewerId } from "@/lib/interviewer/profiles";
import { normalizeStatus } from "./status";
import type { GradingResult } from "./grading";

/**
 * Pure state machine for the live interview room (P10). No React, no I/O:
 * `useInterviewMachine` wraps it in useReducer and the flow hook feeds it events.
 *
 *   loading -> ready -> asking -> listening -> recording -> transcribing -> grading -> feedback
 *   feedback -> asking (follow-up / next question) | listening (record again)
 *   asking -> completing (closing line spoken) -> done (report ready)
 *   loading | listening -> error
 */
export type Phase =
  | "loading"
  | "ready"
  | "asking"
  | "listening"
  | "recording"
  | "transcribing"
  | "grading"
  | "feedback"
  | "completing"
  | "done"
  | "error";

/** Phase names the page used before the machine; effects and labels still key off these. */
export type LegacyPhase =
  | "loading" | "ready" | "speaking" | "listening" | "recording"
  | "processing" | "feedback" | "completed" | "error";

export interface Question {
  id: number;
  question: string;
  category: string;
  difficulty: string;
  answer_transcript?: string;
  grading?: GradingResult;
}

/** Session as returned by GET /api/v1/sessions/:id. */
export interface ApiSession {
  id: string;
  questions: Question[];
  topic: string;
  difficulty: string;
  duration: string;
  interviewer?: InterviewerId;
  status?: string;
  reportId?: string | null;
  progress?: { nextIndex: number; answeredCount: number; scoreSum: number };
}

export interface SessionMeta {
  id: string;
  topic: string;
  difficulty: string;
  duration: string;
  interviewer?: InterviewerId;
}

export interface MachineState {
  phase: Phase;
  session: SessionMeta | null;
  questions: Question[];
  index: number;
  isFollowup: boolean;
  followupText: string;
  transcript: string;
  grading: GradingResult | null;
  answerError: string;
  processingLabel: string;
  answeredCount: number;
  cumulativeScore: number;
  reportId: string | null;
  reportError: string;
  /** Report pipeline step reported by the server while the report generates. */
  reportStep: string;
  error: string;
  codeAnalysis: CodeAnalysis | null;
  isAnalyzingCode: boolean;
  codeCounterQuestion: string;
  isCodeCounterActive: boolean;
}

export const initialState: MachineState = {
  phase: "loading",
  session: null,
  questions: [],
  index: 0,
  isFollowup: false,
  followupText: "",
  transcript: "",
  grading: null,
  answerError: "",
  processingLabel: "",
  answeredCount: 0,
  cumulativeScore: 0,
  reportId: null,
  reportError: "",
  reportStep: "",
  error: "",
  codeAnalysis: null,
  isAnalyzingCode: false,
  codeCounterQuestion: "",
  isCodeCounterActive: false,
};

export type MachineEvent =
  | { type: "LOAD_FAILED"; message: string }
  | { type: "LOADED"; session: ApiSession }
  | { type: "START" }
  | { type: "SPEECH_DONE" }
  | { type: "ADVANCE" }
  | { type: "FINISHED" }
  | { type: "RECORDING_STARTED" }
  | { type: "RECORDING_FAILED"; message: string }
  | { type: "RECORD_AGAIN" }
  | { type: "SUBMIT" }
  /** The candidate typed the answer instead of recording it (PRD 1.5 text-answer mode). */
  | { type: "SUBMIT_TYPED" }
  | { type: "TRANSCRIBING" }
  | { type: "TRANSCRIBED"; transcript: string }
  | { type: "GRADED"; grading: GradingResult }
  | { type: "ANSWER_FAILED"; message: string }
  | { type: "REPORT_REQUESTED" }
  | { type: "REPORT_PROGRESS"; step: string }
  | { type: "REPORT_READY"; reportId: string }
  | { type: "REPORT_FAILED"; message: string }
  | { type: "CODE_ANALYSIS_STARTED" }
  | { type: "CODE_ANALYZED"; analysis: CodeAnalysis | null | undefined }
  | { type: "CODE_FOLLOWUP"; question: string }
  | { type: "CODE_ANALYSIS_DONE" };

// ── Selectors ────────────────────────────────────────────────────────────────

/** True while an interview turn is in progress (everything but loading/ready/finished/error). */
export function isActive(phase: Phase): boolean {
  return (
    phase === "asking" || phase === "listening" || phase === "recording" ||
    phase === "transcribing" || phase === "grading" || phase === "feedback"
  );
}

export function toLegacyPhase(phase: Phase): LegacyPhase {
  switch (phase) {
    case "asking": return "speaking";
    case "transcribing":
    case "grading": return "processing";
    case "completing":
    case "done": return "completed";
    default: return phase;
  }
}

export type Mood = "speaking" | "listening" | "thinking" | "idle";

export function moodFor(phase: Phase): Mood {
  if (phase === "asking") return "speaking";
  if (phase === "listening" || phase === "recording") return "listening";
  if (phase === "transcribing" || phase === "grading") return "thinking";
  return "idle";
}

/** The elapsed-time clock only runs while the interviewer talks or the candidate answers. */
export function timerRunning(phase: Phase): boolean {
  return phase === "asking" || phase === "listening" || phase === "recording";
}

export function currentQuestion(state: MachineState): Question | null {
  return state.questions[state.index] ?? null;
}

export function avgScore(state: Pick<MachineState, "answeredCount" | "cumulativeScore">): number {
  return state.answeredCount > 0 ? Math.round(state.cumulativeScore / state.answeredCount) : 0;
}

export function progressPct(state: Pick<MachineState, "index" | "questions">): number {
  return state.questions.length > 0 ? (state.index / state.questions.length) * 100 : 0;
}

/** Overall verbal + code score, weighted 40/40/20. */
export function blendedScore(grading: GradingResult, analysis: Pick<CodeAnalysis, "correctness_score" | "quality_score">): number {
  return Math.round(
    grading.overall_score * 0.4 + analysis.correctness_score * 0.4 + analysis.quality_score * 0.2,
  );
}

// ── Resume ───────────────────────────────────────────────────────────────────

export type Resume =
  | { kind: "error"; message: string }
  | { kind: "done"; reportId: string }
  | { kind: "report"; index: number }
  | { kind: "ready"; index: number };

/** Where a loaded session should pick up: answered questions are never asked again. */
export function resolveResume(sess: ApiSession): Resume {
  const status = normalizeStatus(sess.status);
  const progress = sess.progress ?? { nextIndex: 0, answeredCount: 0, scoreSum: 0 };
  if (status === "abandoned") {
    return {
      kind: "error",
      message: "This interview was abandoned and can no longer be continued. Start a new one from your dashboard.",
    };
  }
  if (status === "completed" && sess.reportId) return { kind: "done", reportId: sess.reportId };
  const allAnswered = progress.nextIndex >= sess.questions.length;
  const index = Math.min(progress.nextIndex, sess.questions.length - 1);
  if (status === "grading" || status === "report_failed" || status === "completed" || (status === "live" && allAnswered)) {
    // The report route is idempotent: it returns the existing report or retries.
    return { kind: "report", index };
  }
  return { kind: "ready", index };
}

// ── Turn flow ────────────────────────────────────────────────────────────────

export type NextStep =
  | { kind: "followup"; text: string }
  | { kind: "question"; index: number }
  | { kind: "finish" };

/** At most one follow-up per question (including the last), then the next question or the end. */
export function nextStep(state: Pick<MachineState, "grading" | "isFollowup" | "index" | "questions">): NextStep {
  const { grading } = state;
  if (grading?.needs_followup && grading.followup_question && !state.isFollowup) {
    return { kind: "followup", text: grading.followup_question };
  }
  const next = state.index + 1;
  return next >= state.questions.length ? { kind: "finish" } : { kind: "question", index: next };
}

const CODE_RESET = {
  codeAnalysis: null,
  isAnalyzingCode: false,
  codeCounterQuestion: "",
  isCodeCounterActive: false,
} as const;

export function reducer(state: MachineState, event: MachineEvent): MachineState {
  const { phase } = state;
  switch (event.type) {
    case "LOAD_FAILED":
      return phase === "loading" ? { ...state, phase: "error", error: event.message } : state;

    case "LOADED": {
      if (phase !== "loading") return state;
      const sess = event.session;
      const progress = sess.progress ?? { nextIndex: 0, answeredCount: 0, scoreSum: 0 };
      const base: MachineState = {
        ...state,
        session: {
          id: sess.id, topic: sess.topic, difficulty: sess.difficulty,
          duration: sess.duration, interviewer: sess.interviewer,
        },
        questions: sess.questions,
        answeredCount: progress.answeredCount,
        cumulativeScore: progress.scoreSum,
      };
      const resume = resolveResume(sess);
      switch (resume.kind) {
        case "error": return { ...base, phase: "error", error: resume.message };
        case "done": return { ...base, phase: "done", reportId: resume.reportId };
        case "report": return { ...base, phase: "completing", index: resume.index };
        case "ready": return { ...base, phase: "ready", index: resume.index };
      }
    }

    case "START":
      return phase === "ready" ? { ...state, phase: "asking" } : state;

    case "SPEECH_DONE":
      return phase === "asking" ? { ...state, phase: "listening" } : state;

    case "FINISHED":
      return phase === "asking" ? { ...state, phase: "completing" } : state;

    case "ADVANCE": {
      if (phase !== "feedback") return state;
      const step = nextStep(state);
      const cleared = { ...state, answerError: "", grading: null, transcript: "", phase: "asking" as const };
      if (step.kind === "followup") {
        return { ...cleared, isFollowup: true, followupText: step.text };
      }
      return {
        ...cleared,
        ...CODE_RESET,
        isFollowup: false,
        followupText: "",
        index: step.kind === "question" ? step.index : state.index,
      };
    }

    case "RECORDING_STARTED":
      return phase === "listening"
        ? { ...state, phase: "recording", answerError: "", grading: null, transcript: "" }
        : state;

    case "RECORDING_FAILED":
      return phase === "listening"
        ? { ...state, phase: "error", error: event.message, answerError: "", grading: null, transcript: "" }
        : state;

    case "RECORD_AGAIN":
      return phase === "feedback" ? { ...state, phase: "listening" } : state;

    case "SUBMIT":
      return phase === "recording" || phase === "feedback"
        ? { ...state, phase: "transcribing", answerError: "", grading: null, processingLabel: "Finishing your recording…" }
        : state;

    case "SUBMIT_TYPED":
      return phase === "listening"
        ? { ...state, phase: "transcribing", answerError: "", grading: null, processingLabel: "Sending your answer…" }
        : state;

    case "TRANSCRIBING":
      return phase === "transcribing"
        ? { ...state, processingLabel: "Transcribing your recording…" }
        : state;

    case "TRANSCRIBED":
      return phase === "transcribing"
        ? { ...state, phase: "grading", transcript: event.transcript, processingLabel: "Grading your answer…" }
        : state;

    case "GRADED":
      return phase === "grading"
        ? {
            ...state,
            phase: "feedback",
            grading: event.grading,
            answeredCount: state.answeredCount + 1,
            cumulativeScore: state.cumulativeScore + event.grading.overall_score * 10,
          }
        : state;

    case "ANSWER_FAILED":
      return phase === "transcribing" || phase === "grading"
        ? { ...state, phase: "feedback", answerError: event.message }
        : state;

    case "REPORT_REQUESTED":
      return phase === "completing" ? { ...state, reportError: "", reportStep: "" } : state;

    case "REPORT_PROGRESS":
      return phase === "completing" ? { ...state, reportStep: event.step } : state;

    case "REPORT_READY":
      return phase === "completing" ? { ...state, phase: "done", reportId: event.reportId } : state;

    case "REPORT_FAILED":
      return phase === "completing" ? { ...state, reportError: event.message } : state;

    case "CODE_ANALYSIS_STARTED":
      return { ...state, isAnalyzingCode: true };

    case "CODE_ANALYZED": {
      const analysis = event.analysis ?? null;
      let cumulativeScore = state.cumulativeScore;
      // With a verbal grade on the table, swap its score for the blended one.
      if (state.grading && analysis) {
        cumulativeScore += blendedScore(state.grading, analysis) * 10 - state.grading.overall_score * 10;
      }
      return { ...state, codeAnalysis: analysis, cumulativeScore };
    }

    case "CODE_FOLLOWUP":
      return isActive(phase)
        ? {
            ...state,
            phase: "asking",
            codeCounterQuestion: event.question,
            isCodeCounterActive: true,
            isFollowup: true,
            followupText: event.question,
          }
        : state;

    case "CODE_ANALYSIS_DONE":
      return { ...state, isAnalyzingCode: false };
  }
}
