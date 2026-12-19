import type { BrowserAntiCheatStatus } from "@/hooks/useBrowserAntiCheat";
import type { LegacyPhase, MachineState, Question } from "@/lib/interview/machine";
import AnswerPanel from "./AnswerPanel";
import { ActivityLog, IntegrityWarning } from "./IntegrityBanner";
import QuestionPanel from "./QuestionPanel";

interface QuestionStageProps {
  state: MachineState;
  phase: LegacyPhase;
  question: Question;
  liveTranscript: string;
  browserAntiCheat: BrowserAntiCheatStatus;
  onStartRecording: () => void;
  onStopAndSubmit: () => void;
  onSubmitTyped: (text: string) => void;
  onRetry: () => void;
  onRecordAgain: () => void;
  onContinue: () => void;
}

/** Integrity warning, current question, activity log and the answer controls (shared by both layouts). */
export default function QuestionStage({
  state, phase, question, liveTranscript, browserAntiCheat,
  onStartRecording, onStopAndSubmit, onSubmitTyped, onRetry, onRecordAgain, onContinue,
}: QuestionStageProps) {
  return (
    <>
      <IntegrityWarning status={browserAntiCheat} />
      <QuestionPanel question={question} index={state.index} isFollowup={state.isFollowup} followupText={state.followupText} />
      <ActivityLog events={browserAntiCheat.events} />
      <AnswerPanel
        phase={phase}
        liveTranscript={liveTranscript}
        processingLabel={state.processingLabel}
        grading={state.grading}
        transcript={state.transcript}
        answerError={state.answerError}
        isFollowup={state.isFollowup}
        isLastQuestion={state.index + 1 >= state.questions.length}
        onStartRecording={onStartRecording}
        onStopAndSubmit={onStopAndSubmit}
        onSubmitTyped={onSubmitTyped}
        onRetry={onRetry}
        onRecordAgain={onRecordAgain}
        onContinue={onContinue}
      />
    </>
  );
}
