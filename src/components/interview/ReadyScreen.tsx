import { Brain, ShieldAlert } from "lucide-react";
import type { AvatarStatus } from "@/hooks/useInterviewerStage";

interface ReadyScreenProps {
  topic?: string;
  difficulty?: string;
  duration?: string;
  questionCount: number;
  /** Zero-based index the interview resumes at. */
  resumeIndex: number;
  avatarStatus: AvatarStatus;
  onStart: () => void;
}

export default function ReadyScreen({ topic, difficulty, duration, questionCount, resumeIndex, avatarStatus, onStart }: ReadyScreenProps) {
  return (
    <div className="text-center space-y-6">
      <div className="w-20 h-20 rounded-full bg-primary/10 flex items-center justify-center mx-auto border border-primary/20 shadow-sm">
        <Brain className="w-10 h-10 text-primary" />
      </div>
      <h2 className="text-2xl font-bold text-foreground">Ready to Begin?</h2>
      <p className="text-muted-foreground font-medium">
        {topic} • {difficulty} • {duration}
      </p>
      <p className="text-muted-foreground text-sm">
        {questionCount} questions prepared. The AI interviewer will speak each question aloud.
      </p>
      {resumeIndex > 0 && (
        <p className="text-primary text-sm font-semibold">
          Continuing where you left off: question {resumeIndex + 1} of {questionCount}.
        </p>
      )}
      <div className="flex items-center gap-2 px-4 py-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-500 text-sm">
        <ShieldAlert className="w-4 h-4 shrink-0" />
        <span>
          Clicking &quot;Start Interview&quot; will enter <strong>fullscreen mode</strong>.
          Tab switching and minimizing are not allowed. 3 violations will terminate the session.
        </span>
      </div>
      {avatarStatus === "error" && <p role="status" className="text-sm text-amber-500">The 3D interviewer is unavailable. You can still continue with voice.</p>}
      <button onClick={onStart} disabled={avatarStatus === "loading"}
        className="px-10 py-4 bg-primary rounded-2xl text-primary-foreground font-bold text-lg hover:bg-primary/90 transition shadow-md disabled:opacity-60 disabled:cursor-wait">
        {avatarStatus === "loading" ? "Preparing interviewer…" : "Start Interview"}
      </button>
    </div>
  );
}
