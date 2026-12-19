"use client";

import { useState } from "react";
import { Keyboard, Loader2, Mic, Square } from "lucide-react";
import AnswerFeedback from "@/components/interviewer/AnswerFeedback";
import type { GradingResult } from "@/lib/interview/grading";
import type { LegacyPhase } from "@/lib/interview/machine";
import { TypedAnswerForm } from "./TypedAnswerForm";

interface AnswerPanelProps {
  phase: LegacyPhase;
  liveTranscript: string;
  processingLabel: string;
  grading: GradingResult | null;
  transcript: string;
  answerError: string;
  isFollowup: boolean;
  isLastQuestion: boolean;
  onStartRecording: () => void;
  onStopAndSubmit: () => void;
  onSubmitTyped: (text: string) => void;
  onRetry: () => void;
  onRecordAgain: () => void;
  onContinue: () => void;
}

/** Everything the candidate does to answer: mic button, recording, grading wait, feedback. */
export default function AnswerPanel({
  phase, liveTranscript, processingLabel, grading, transcript, answerError, isFollowup, isLastQuestion,
  onStartRecording, onStopAndSubmit, onSubmitTyped, onRetry, onRecordAgain, onContinue,
}: AnswerPanelProps) {
  const [typing, setTyping] = useState(false);
  return (
    <>
      {phase === "listening" && typing && (
        <TypedAnswerForm
          onSubmit={(text) => {
            setTyping(false);
            onSubmitTyped(text);
          }}
          onUseMicrophone={() => setTyping(false)}
        />
      )}

      {phase === "listening" && !typing && (
        <div className="flex flex-col items-center gap-5">
          <p className="text-muted-foreground font-medium text-sm">
            Your turn to answer. Press the button to start recording.
          </p>
          <button
            onClick={onStartRecording}
            aria-label="Start recording your answer"
            className="w-20 h-20 rounded-full bg-primary flex items-center justify-center shadow-[0_0_40px_rgba(249,115,22,0.4)] hover:shadow-[0_0_60px_rgba(249,115,22,0.6)] transition-all hover:scale-105"
          >
            <Mic className="w-8 h-8 text-primary-foreground" />
          </button>
          <p className="text-xs text-muted-foreground font-medium">
            Press & hold, or click to start
          </p>
          <button
            type="button"
            onClick={() => setTyping(true)}
            className="flex items-center gap-2 text-sm font-medium text-primary underline underline-offset-2 hover:text-primary/80"
          >
            <Keyboard className="w-4 h-4" aria-hidden="true" />
            Type your answer instead
          </button>
        </div>
      )}

      {phase === "recording" && (
        <div className="flex flex-col items-center gap-5">
          <div className="flex items-center gap-2 text-red-400">
            <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            <span className="text-sm font-medium">
              Recording... speak your answer
            </span>
          </div>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5, 6, 7].map((i) => (
              <div
                key={i}
                className="w-1 bg-red-500 rounded-full animate-bounce"
                style={{
                  height: `${6 + Math.sin(i) * 10 + 10}px`,
                  animationDelay: `${i * 0.08}s`,
                }}
              />
            ))}
          </div>
          {liveTranscript && <p role="status" className="max-w-xl text-sm text-muted-foreground">{liveTranscript}</p>}
          <button
            onClick={onStopAndSubmit}
            className="flex items-center gap-2 px-8 py-3 bg-red-500/20 border border-red-500/50 rounded-xl text-red-400 font-semibold hover:bg-red-500/30 transition"
          >
            <Square className="w-4 h-4 fill-current" />
            Stop & Submit
          </button>
        </div>
      )}

      {phase === "processing" && (
        <div className="flex flex-col items-center gap-4">
          <div className="flex items-center gap-3 px-6 py-3 bg-card border border-border shadow-sm rounded-xl">
            <Loader2 className="w-5 h-5 text-primary animate-spin" />
            <span role="status" className="text-foreground font-medium text-sm">
              {processingLabel}
            </span>
          </div>
        </div>
      )}

      {phase === "feedback" && (
        <AnswerFeedback grading={grading} transcript={transcript} error={answerError}
          isFollowup={isFollowup} isLastQuestion={isLastQuestion}
          onRetry={onRetry} onRecordAgain={onRecordAgain} onContinue={onContinue} />
      )}
    </>
  );
}
