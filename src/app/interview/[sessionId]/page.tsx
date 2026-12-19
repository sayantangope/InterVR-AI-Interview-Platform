"use client";

import { useParams, useRouter } from "next/navigation";
import { Group as PanelGroup, Panel, Separator as PanelResizeHandle } from "react-resizable-panels";
import { CameraMicConsent } from "@/components/CameraMicConsent";
import IntegrityViolationOverlay from "@/components/IntegrityViolationOverlay";
import AvatarPanel from "@/components/interview/AvatarPanel";
import CodePanel, { CodeCounterBanner } from "@/components/interview/CodePanel";
import QuestionStage from "@/components/interview/QuestionStage";
import ReadyScreen from "@/components/interview/ReadyScreen";
import StatusBar from "@/components/interview/StatusBar";
import { CompletionScreen, ErrorScreen, LoadingScreen } from "@/components/interview/StatusScreens";
import { useAnswerRecording } from "@/hooks/useAnswerRecording";
import { useCameraMicConsent } from "@/hooks/useCameraMicConsent";
import { useElapsedTimer } from "@/hooks/useElapsedTimer";
import { useInterviewFlow } from "@/hooks/useInterviewFlow";
import { useInterviewMachine } from "@/hooks/useInterviewMachine";
import { useInterviewerStage } from "@/hooks/useInterviewerStage";
import { MAX_VIOLATIONS, useIntegrityLock } from "@/hooks/useIntegrityLock";
import { useIntegrityReporting } from "@/hooks/useIntegrityReporting";
import { inferLanguageFromTopic } from "@/lib/interview/language";
import { avgScore, currentQuestion, isActive, moodFor, progressPct } from "@/lib/interview/machine";

/** Live interview room: composes the state machine, its hooks and the interview components. */
export default function InterviewRoomPage() {
  const sessionId = useParams().sessionId as string;
  const router = useRouter();

  const consent = useCameraMicConsent();
  const machine = useInterviewMachine();
  const { state, legacyPhase: phase } = machine;
  const recording = useAnswerRecording();
  const stage = useInterviewerStage(state.session?.interviewer, phase, sessionId);
  const lock = useIntegrityLock(phase, stage.speech.cancel);
  const proctor = useIntegrityReporting(phase, sessionId);
  const elapsedSeconds = useElapsedTimer(state.phase);
  const flow = useInterviewFlow({
    sessionId,
    machine,
    recording,
    speak: stage.speech.speak,
    enterFullscreen: lock.enterFullscreen,
    flushPendingEvents: proctor.flushPending,
    startWebcam: proctor.startWebcam,
    canStart: stage.avatarStatus !== "loading" && consent.status === "granted",
  });

  const toDashboard = () => router.push("/dashboard");
  const average = avgScore(state);

  if (state.phase === "loading") return <LoadingScreen />;
  if (state.phase === "error") return <ErrorScreen message={state.error} onBack={toDashboard} />;
  if (phase === "completed")
    return (
      <CompletionScreen
        answeredCount={state.answeredCount}
        avgScore={average}
        reportId={state.reportId}
        reportError={state.reportError}
        reportStep={state.reportStep}
        onViewReport={() => router.push(`/report/${state.reportId}`)}
        onRetryReport={() => void flow.generateReport()}
        onBack={toDashboard}
      />
    );

  // The first question's layout is chosen on the ready screen too, so starting the
  // interview keeps the already-rendered canvas and GPU resources.
  const question = currentQuestion(state);
  const isCodingQuestion = question?.category === "coding";

  const avatar = (
    <AvatarPanel
      frameRef={stage.frameRef}
      interviewer={stage.interviewer}
      mood={moodFor(state.phase)}
      phase={phase}
      speech={stage.speech}
      onAvatarStatusChange={stage.setAvatarStatus}
    />
  );
  // Camera and microphone are only requested after the notice is accepted (PRD 1.5);
  // opening an interview link directly lands here too.
  const readyScreen = consent.status === "needed" ? (
    <CameraMicConsent
      onAccept={() => void consent.accept()}
      onDecline={toDashboard}
      declineLabel="Back to dashboard"
      pending={consent.pending}
      error={consent.error}
    />
  ) : (
    <ReadyScreen
      topic={state.session?.topic}
      difficulty={state.session?.difficulty}
      duration={state.session?.duration}
      questionCount={state.questions.length}
      resumeIndex={state.index}
      avatarStatus={stage.avatarStatus}
      onStart={() => void flow.start()}
    />
  );
  const questionStage = question && (
    <QuestionStage
      state={state}
      phase={phase}
      question={question}
      liveTranscript={recording.liveTranscript}
      browserAntiCheat={proctor.browserAntiCheat}
      onStartRecording={() => void flow.startRecording()}
      onStopAndSubmit={() => void flow.submitAnswer()}
      onSubmitTyped={(text) => void flow.submitTypedAnswer(text)}
      onRetry={() => void flow.submitAnswer(true)}
      onRecordAgain={flow.recordAgain}
      onContinue={() => void flow.proceedNext()}
    />
  );

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <StatusBar
        elapsedSeconds={elapsedSeconds}
        questionNumber={Math.min(state.index + 1, state.questions.length)}
        questionCount={state.questions.length}
        answeredCount={state.answeredCount}
        avgScore={average}
        progressPct={progressPct(state)}
        active={isActive(state.phase)}
        violationCount={lock.violationCount}
        maxViolations={MAX_VIOLATIONS}
        browserAntiCheat={proctor.browserAntiCheat}
        antiCheatStatus={proctor.antiCheatStatus}
        webcamEnabled={proctor.webcamEnabled}
        videoRef={proctor.videoRef}
        onFullscreen={lock.enterFullscreen}
      />

      {isCodingQuestion ? (
        /* Side-by-side layout: interviewer and question on the left, code sandbox on the right */
        <PanelGroup orientation="horizontal" className="flex-1 flex min-h-0">
          <Panel defaultSize="40%" minSize="30%">
            <div className="h-full overflow-y-auto p-6 flex flex-col gap-6">
              {avatar}
              {phase === "ready" ? readyScreen : questionStage && <>
                {questionStage}
                {state.isCodeCounterActive && <CodeCounterBanner question={state.codeCounterQuestion} />}
              </>}
            </div>
          </Panel>
          <PanelResizeHandle className="w-1.5 bg-border hover:bg-primary/50 transition-colors cursor-col-resize relative z-20" />
          <Panel defaultSize="60%" minSize="40%">
            <CodePanel
              ready={phase === "ready"}
              language={inferLanguageFromTopic(state.session?.topic || "")}
              questionContext={question?.question || ""}
              isAnalyzing={state.isAnalyzingCode}
              analysis={state.codeAnalysis}
              onCodeSubmit={(code, language) => void flow.submitCode(code, language)}
            />
          </Panel>
        </PanelGroup>
      ) : (
        /* Single-column layout for non-coding questions */
        <div className="flex-1 flex flex-col items-center px-4 py-6 max-w-4xl mx-auto w-full gap-5">
          {avatar}
          {phase === "ready" ? readyScreen : questionStage}
        </div>
      )}

      {lock.showViolationOverlay && (
        <IntegrityViolationOverlay
          violationCount={lock.violationCount}
          maxViolations={MAX_VIOLATIONS}
          onResume={lock.handleResumeAfterViolation}
          isTerminated={lock.isInterviewTerminated}
        />
      )}
    </div>
  );
}
