import { AlertCircle, Loader2, Trophy } from "lucide-react";

export function LoadingScreen() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="flex flex-col items-center gap-4">
        <Loader2 className="w-12 h-12 text-primary animate-spin" />
        <p className="text-muted-foreground text-lg font-medium">Loading interview session...</p>
      </div>
    </div>
  );
}

export function ErrorScreen({ message, onBack }: { message: string; onBack: () => void }) {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="flex flex-col items-center gap-4 text-center max-w-md">
        <AlertCircle className="w-16 h-16 text-destructive" />
        <p className="text-foreground text-xl font-bold">Something went wrong</p>
        <p className="text-muted-foreground">{message}</p>
        <button
          onClick={onBack}
          className="mt-4 px-6 py-3 bg-primary rounded-xl text-primary-foreground font-semibold shadow-sm hover:bg-primary/90 transition"
        >
          Back to Dashboard
        </button>
      </div>
    </div>
  );
}

export const REPORT_PROGRESS_STEPS = [
  { key: "scoring", label: "Scoring your answers" },
  { key: "integrity", label: "Checking interview integrity" },
  { key: "writing", label: "Writing your feedback" },
  { key: "saving", label: "Saving your report" },
] as const;

/** The report pipeline's steps: done, current (aria-current) and still to do. Shows nothing until the server reports a step. */
export function ReportProgress({ step }: { step: string }) {
  const current = REPORT_PROGRESS_STEPS.findIndex((s) => s.key === step);
  if (current < 0) return null;
  return (
    <ol className="space-y-1 text-left text-sm" aria-label="Report progress">
      {REPORT_PROGRESS_STEPS.map((s, i) => (
        <li
          key={s.key}
          aria-current={i === current ? "step" : undefined}
          className={i === current ? "font-semibold text-foreground" : i < current ? "text-muted-foreground" : "text-muted-foreground/60"}
        >
          <span aria-hidden="true">{i < current ? "✓" : i === current ? "›" : "·"}</span> {s.label}
          {i < current && <span className="sr-only"> (done)</span>}
        </li>
      ))}
    </ol>
  );
}

interface CompletionScreenProps {
  answeredCount: number;
  avgScore: number;
  reportId: string | null;
  reportError: string;
  reportStep?: string;
  onViewReport: () => void;
  onRetryReport: () => void;
  onBack: () => void;
}

export function CompletionScreen({ answeredCount, avgScore, reportId, reportError, reportStep = "", onViewReport, onRetryReport, onBack }: CompletionScreenProps) {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="flex flex-col items-center gap-6 text-center max-w-md px-4">
        <div className="w-24 h-24 rounded-full bg-primary flex items-center justify-center shadow-[0_0_40px_rgba(249,115,22,0.3)]">
          <Trophy className="w-12 h-12 text-primary-foreground" />
        </div>
        <h1 className="text-3xl font-extrabold text-foreground">
          Interview Complete!
        </h1>
        <p className="text-muted-foreground font-medium">
          You answered {answeredCount} questions with an average score of{" "}
          <span className="text-primary font-bold">{avgScore}%</span>
        </p>
        {reportId ? (
          <button
            onClick={onViewReport}
            className="mt-2 px-8 py-4 bg-primary rounded-2xl text-primary-foreground font-bold text-lg hover:opacity-90 transition shadow-md"
          >
            View Full Report →
          </button>
        ) : reportError ? (
          <div role="alert" className="space-y-3 text-sm">
            <p className="text-amber-500">{reportError}</p>
            <button onClick={onRetryReport} className="rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground">Retry report</button>
          </div>
        ) : (
          <div className="space-y-3" role="status" aria-live="polite">
            <div className="flex items-center justify-center gap-2 text-muted-foreground font-medium">
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
              Generating your report...
            </div>
            <ReportProgress step={reportStep} />
          </div>
        )}
        <button
          onClick={onBack}
          className="text-muted-foreground hover:text-foreground text-sm font-semibold transition"
        >
          Back to Dashboard
        </button>
      </div>
    </div>
  );
}
