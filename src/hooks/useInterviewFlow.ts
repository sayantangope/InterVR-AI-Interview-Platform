"use client";

import { useCallback, useEffect, useRef } from "react";
import type { CodeAnalysis } from "@/components/CodeSandbox";
import { trackOnce } from "@/lib/analytics";
import { api, ApiError } from "@/lib/api-client";
import { parseGradingResult } from "@/lib/interview/grading";
import { isActive, nextStep, resolveResume, type ApiSession } from "@/lib/interview/machine";
import { waitForReport } from "@/lib/interview/report-poll";
import type { useAnswerRecording } from "@/hooks/useAnswerRecording";
import type { InterviewMachine } from "@/hooks/useInterviewMachine";

export interface FlowDeps {
  sessionId: string;
  machine: InterviewMachine;
  recording: ReturnType<typeof useAnswerRecording>;
  speak: (text: string) => Promise<void>;
  enterFullscreen: () => Promise<void>;
  /** Sends unsent browser-activity events; resolves before the report is requested. */
  flushPendingEvents: () => Promise<void>;
  startWebcam: () => Promise<void>;
  /** False while the 3D interviewer is still preparing. */
  canStart: boolean;
}

/**
 * The room's async flows (load, speak, record, STT, grade, report, code review).
 * Each one dispatches machine events; state transitions live in the reducer.
 */
export function useInterviewFlow(deps: FlowDeps) {
  const { send } = deps.machine;
  const { sessionId } = deps;
  const depsRef = useRef(deps);
  useEffect(() => {
    depsRef.current = deps;
  });
  const lastAnswerRef = useRef<{ audio: Blob; transcript: string; key: string } | null>(null);
  const submittingRef = useRef(false);
  const advancingRef = useRef(false);
  const answerAbortRef = useRef<AbortController | null>(null);
  const pollAbortRef = useRef(new AbortController());
  useEffect(() => {
    const controller = new AbortController();
    pollAbortRef.current = controller;
    return () => controller.abort();
  }, []);

  // ── Report ──────────────────────────────────────────────────────────────────
  const generateReport = useCallback(async () => {
    send({ type: "REPORT_REQUESTED" });
    try {
      // The server builds the integrity summary from stored events, not from the client.
      await depsRef.current.flushPendingEvents();

      const data = await api<{ status?: string; reportId?: string }>(`/sessions/${sessionId}/complete`, {
        method: "POST",
        signal: AbortSignal.timeout(15_000),
        fallback: "Could not generate your report.",
      });
      trackOnce("interview_completed", sessionId, { questionsAnswered: depsRef.current.machine.stateRef.current.answeredCount });
      // 202 means the report is queued: poll until it is ready.
      const reportId = data.reportId ?? (await waitForReport(sessionId, {
          signal: pollAbortRef.current.signal,
          onProgress: (step) => send({ type: "REPORT_PROGRESS", step }),
        }));
      send({ type: "REPORT_READY", reportId });
    } catch (error) {
      send({
        type: "REPORT_FAILED",
        message: error instanceof Error ? error.message : "Report generation failed. Please retry.",
      });
    }
  }, [send, sessionId]);

  // ── Load session ────────────────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      let sess: ApiSession | null = null;
      try {
        sess = (await api<{ session: ApiSession }>(`/sessions/${sessionId}`)).session;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          send({ type: "LOAD_FAILED", message: "Not authenticated" });
          return;
        }
      }
      if (!sess || !sess.questions?.length) {
        send({ type: "LOAD_FAILED", message: "Session not found or questions missing" });
        return;
      }

      send({ type: "LOADED", session: sess });
      const resume = resolveResume(sess);
      if (resume.kind === "report") {
        void generateReport();
        return;
      }
      if (resume.kind !== "ready") return;
      await depsRef.current.startWebcam();
    };
    void load();
  }, [sessionId, send, generateReport]);

  useEffect(() => () => { answerAbortRef.current?.abort(); }, []);

  // ── Start ───────────────────────────────────────────────────────────────────
  const start = useCallback(async () => {
    const d = depsRef.current;
    if (!d.canStart) return;
    await d.enterFullscreen();

    // Preload voices (some browsers load them lazily)
    window.speechSynthesis?.getVoices();

    const { questions, index, session } = d.machine.stateRef.current;
    const q = questions[index];
    if (!q) return;
    send({ type: "START" });
    // A resumed interview (index > 0) was already counted when it first started.
    if (index === 0) trackOnce("interview_started", sessionId, { difficulty: session?.difficulty, duration: session?.duration });
    await depsRef.current.speak(`Question ${index + 1}: ${q.question}`);
    send({ type: "SPEECH_DONE" });
  }, [send, sessionId]);

  // ── Recording ───────────────────────────────────────────────────────────────
  const startRecording = useCallback(async () => {
    try {
      lastAnswerRef.current = null;
      await depsRef.current.recording.start();
      send({ type: "RECORDING_STARTED" });
    } catch {
      send({ type: "RECORDING_FAILED", message: "Microphone access denied. Please allow microphone access." });
    }
  }, [send]);

  const recordAgain = useCallback(() => send({ type: "RECORD_AGAIN" }), [send]);

  // ── Submit answer ───────────────────────────────────────────────────────────
  const submitAnswer = useCallback(async (retry = false, typedAnswer?: string) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    const controller = new AbortController();
    answerAbortRef.current = controller;
    const { index, isFollowup } = depsRef.current.machine.stateRef.current;
    const typed = typedAnswer !== undefined;
    if (typed) lastAnswerRef.current = null; // a fresh answer gets a fresh idempotency key
    send({ type: typed ? "SUBMIT_TYPED" : "SUBMIT" });
    try {
      const recorded = typed
        ? { audio: new Blob([]), transcript: typedAnswer }
        : retry ? lastAnswerRef.current : await depsRef.current.recording.stop();
      if (!recorded) throw new Error("No recorded answer is available. Please record again.");
      const answer = { ...recorded, key: lastAnswerRef.current?.key ?? crypto.randomUUID() };
      lastAnswerRef.current = answer;
      let answerText = answer.transcript.trim();

      // The live transcript is already available at Stop; skip decoding and
      // uploading unused PCM analysis before transcription or grading.
      if (!answerText) {
        if (!answer.audio.size) throw new Error("No audio was recorded. Please record again.");
        send({ type: "TRANSCRIBING" });
        const formData = new FormData();
        formData.append("audio", answer.audio, answer.audio.type.includes("mp4") ? "answer.mp4" : "answer.webm");
        const data = await api<{ transcript?: unknown }>(`/sessions/${sessionId}/stt`, {
          method: "POST", body: formData,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(35_000)]),
          fallback: "Transcription failed. Please retry.",
        });
        answerText = typeof data.transcript === "string" ? data.transcript.trim() : "";
        if (!answerText) throw new Error("No speech was detected. Please record your answer again.");
        lastAnswerRef.current = { ...answer, transcript: answerText };
      }
      send({ type: "TRANSCRIBED", transcript: answerText });

      // The server loads the question, rubric and candidate context itself;
      // the client only says which question and whether it is the follow-up.
      // One Idempotency-Key per recorded answer, reused on retry, so a repeat never adds a second attempt.
      const data = await api<{ grading: unknown }>(`/sessions/${sessionId}/turns`, {
        method: "POST",
        headers: { "Idempotency-Key": answer.key },
        json: { questionIndex: index, answer: answerText, isFollowup },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(40_000)]),
        fallback: "Grading failed. Please retry.",
      });
      const result = parseGradingResult(data.grading);
      if (controller.signal.aborted) return;
      send({ type: "GRADED", grading: result });
    } catch (error) {
      if (controller.signal.aborted) return;
      send({
        type: "ANSWER_FAILED",
        message: error instanceof Error && error.name !== "TimeoutError"
          ? error.message
          : "This request took too long. Your recording is saved; please retry.",
      });
    } finally {
      submittingRef.current = false;
    }
  }, [send, sessionId]);

  /** Answer by typing instead of speaking: same grading path, no recording or transcription. */
  const submitTypedAnswer = useCallback((text: string) => submitAnswer(false, text), [submitAnswer]);

  // ── Next question / follow-up / finish ──────────────────────────────────────
  const proceedNext = useCallback(async () => {
    const machine = depsRef.current.machine;
    if (advancingRef.current || machine.stateRef.current.phase !== "feedback") return;
    advancingRef.current = true;
    lastAnswerRef.current = null;
    try {
      const state = machine.stateRef.current;
      const step = nextStep(state);
      send({ type: "ADVANCE" });
      const { speak } = depsRef.current;

      if (step.kind === "followup") {
        await speak(`Follow-up: ${step.text}`);
        send({ type: "SPEECH_DONE" });
        return;
      }
      if (step.kind === "finish") {
        await speak("Excellent! That concludes our interview. Let me prepare your performance report now.");
        send({ type: "FINISHED" });
        void generateReport();
        return;
      }
      await speak(`Question ${step.index + 1}: ${state.questions[step.index].question}`);
      send({ type: "SPEECH_DONE" });
    } finally {
      advancingRef.current = false;
    }
  }, [send, generateReport]);

  // ── Code review ─────────────────────────────────────────────────────────────
  const submitCode = useCallback(async (code: string, language: string) => {
    send({ type: "CODE_ANALYSIS_STARTED" });
    try {
      const data = await api<{ analysis: CodeAnalysis }>(`/sessions/${sessionId}/code-analysis`, {
        method: "POST",
        json: { questionIndex: depsRef.current.machine.stateRef.current.index, code, language },
      });
      send({ type: "CODE_ANALYZED", analysis: data.analysis });

      // A counter-question is asked aloud and answered like a follow-up.
      if (data.analysis?.has_counter_question && data.analysis?.counter_question
        && isActive(depsRef.current.machine.stateRef.current.phase)) {
        send({ type: "CODE_FOLLOWUP", question: data.analysis.counter_question });
        await depsRef.current.speak(`Interesting approach. Here is a follow-up: ${data.analysis.counter_question}`);
        send({ type: "SPEECH_DONE" });
      }
    } catch (err) {
      console.error("Code analysis failed:", err);
    } finally {
      send({ type: "CODE_ANALYSIS_DONE" });
    }
  }, [send, sessionId]);

  return { start, startRecording, recordAgain, submitAnswer, submitTypedAnswer, proceedNext, generateReport, submitCode };
}
