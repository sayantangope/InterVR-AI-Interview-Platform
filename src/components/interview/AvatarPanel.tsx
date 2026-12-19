import type { RefObject } from "react";
import InterviewerPanel from "@/components/interviewer/InterviewerPanel";
import type { SpeechFrame, useInterviewerSpeech } from "@/hooks/useInterviewerSpeech";
import type { AvatarStatus } from "@/hooks/useInterviewerStage";
import type { LegacyPhase, Mood } from "@/lib/interview/machine";
import type { InterviewerId } from "@/lib/interviewer/profiles";

interface AvatarPanelProps {
  frameRef: RefObject<SpeechFrame> | { current: SpeechFrame };
  interviewer: InterviewerId;
  mood: Mood;
  phase: LegacyPhase;
  speech: ReturnType<typeof useInterviewerSpeech>;
  onAvatarStatusChange: (status: AvatarStatus) => void;
}

/** The 3D interviewer with voice status; the label under it is the legacy phase name. */
export default function AvatarPanel({ frameRef, interviewer, mood, phase, speech, onAvatarStatusChange }: AvatarPanelProps) {
  return (
    <InterviewerPanel
      frameRef={frameRef}
      interviewer={interviewer}
      mood={mood}
      phaseLabel={phase}
      engine={speech.engine}
      modelLoading={speech.loading}
      modelProgress={speech.progress}
      voiceError={speech.error}
      onPreloadVoice={() => void speech.preload()}
      onAvatarStatusChange={onAvatarStatusChange}
    />
  );
}
