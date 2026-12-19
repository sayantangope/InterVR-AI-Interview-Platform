import type { RefObject } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart2,
  Brain,
  CheckCircle2,
  Clock,
  Loader2,
  Maximize,
  ShieldAlert,
} from "lucide-react";
import type { BrowserAntiCheatStatus } from "@/hooks/useBrowserAntiCheat";
import type { AntiCheatStatus } from "@/hooks/useVideoAntiCheat";

const formatTime = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

function WebcamMonitor({
  videoRef,
  antiCheatStatus,
  webcamEnabled,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  antiCheatStatus: AntiCheatStatus;
  webcamEnabled: boolean;
}) {
  return (
    <div className="flex items-center gap-4 border-l border-border pl-4 ml-2">
      <div className="relative">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-24 h-16 rounded-lg object-cover bg-muted border border-border shadow-inner"
        />
        {!antiCheatStatus.isReady && webcamEnabled && (
          <div className="absolute inset-0 flex items-center justify-center bg-muted/80 rounded-lg">
            <Loader2 className="w-5 h-5 text-primary animate-spin" />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1 w-32 border border-border bg-card/60 shadow-sm p-2 rounded relative overflow-hidden backdrop-blur-sm">
        {antiCheatStatus.isFlagged && (
          <div className="absolute inset-0 bg-red-500/10 animate-pulse pointer-events-none" />
        )}
        <div className="flex items-center justify-between text-[10px] font-mono">
          <span className="text-muted-foreground">YAW</span>
          <span
            className={
              Math.abs(antiCheatStatus.yaw) > 15
                ? "text-red-500 font-bold"
                : "text-foreground"
            }
          >
            {antiCheatStatus.yaw.toFixed(0)}°
          </span>
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono">
          <span className="text-muted-foreground">PITCH</span>
          <span
            className={
              Math.abs(antiCheatStatus.pitch) > 12
                ? "text-red-500 font-bold"
                : "text-foreground"
            }
          >
            {antiCheatStatus.pitch.toFixed(0)}°
          </span>
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono mt-0.5 pt-0.5 border-t border-border">
          <span className="text-muted-foreground flex items-center gap-1">
            <Activity className="w-3 h-3" /> GAZE
          </span>
          {antiCheatStatus.isGazeOffCenter ? (
            <AlertTriangle className="w-3 h-3 text-red-500 animate-pulse" />
          ) : (
            <span className="text-emerald-500 font-semibold">OK</span>
          )}
        </div>
      </div>
    </div>
  );
}

interface StatusBarProps {
  elapsedSeconds: number;
  questionNumber: number;
  questionCount: number;
  answeredCount: number;
  avgScore: number;
  progressPct: number;
  /** An interview turn is in progress: shows the violation badge and fullscreen button. */
  active: boolean;
  violationCount: number;
  maxViolations: number;
  browserAntiCheat: BrowserAntiCheatStatus;
  antiCheatStatus: AntiCheatStatus;
  webcamEnabled: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  onFullscreen: () => void;
}

/** Top bar (timer, progress counts, integrity badges, webcam monitor) and the progress line. */
export default function StatusBar({
  elapsedSeconds, questionNumber, questionCount, answeredCount, avgScore, progressPct, active,
  violationCount, maxViolations, browserAntiCheat, antiCheatStatus, webcamEnabled, videoRef, onFullscreen,
}: StatusBarProps) {
  return (
    <>
      {/* Top Bar */}
      <div className="border-b border-border bg-card/80 backdrop-blur px-6 py-4 flex items-center justify-between shadow-sm relative z-10">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shadow-sm">
            <Brain className="w-4 h-4 text-primary-foreground" />
          </div>
          <span className="font-bold text-foreground">
            InterVR{" "}
            <span className="text-muted-foreground font-normal text-sm">
              / Live Session
            </span>
          </span>
        </div>
        <div className="flex items-center gap-6 text-sm text-muted-foreground font-medium">
          <div className="flex items-center gap-1.5">
            <Clock className="w-4 h-4" />
            <span className="font-mono">{formatTime(elapsedSeconds)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <BarChart2 className="w-4 h-4" />
            <span>
              Q {questionNumber}/
              {questionCount}
            </span>
          </div>
          {answeredCount > 0 && (
            <div className="flex items-center gap-1.5 text-emerald-500">
              <CheckCircle2 className="w-4 h-4" />
              <span className="font-bold">{avgScore}%</span>
            </div>
          )}

          {/* Browser Anti-Cheat Counter */}
          {(browserAntiCheat.tabSwitchCount > 0 || browserAntiCheat.pasteCount > 0) && (
            <div className="flex items-center gap-1.5 text-amber-400 text-xs font-mono">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                {[
                  browserAntiCheat.tabSwitchCount > 0 && `${browserAntiCheat.tabSwitchCount} switch${browserAntiCheat.tabSwitchCount !== 1 ? "es" : ""}`,
                  browserAntiCheat.pasteCount > 0 && `${browserAntiCheat.pasteCount} paste${browserAntiCheat.pasteCount !== 1 ? "s" : ""}`,
                ].filter(Boolean).join(" · ")}
              </span>
            </div>
          )}

          {/* Violation Counter Badge */}
          {active && (
            <div className={`flex items-center gap-1.5 text-xs font-mono px-2 py-1 rounded-lg border ${
              violationCount === 0
                ? "text-emerald-500 border-emerald-500/30 bg-emerald-500/10"
                : violationCount === 1
                ? "text-amber-500 border-amber-500/30 bg-amber-500/10"
                : "text-red-500 border-red-500/30 bg-red-500/10"
            }`}>
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>{violationCount}/{maxViolations} violations</span>
            </div>
          )}

          {/* Fullscreen Re-enter Button */}
          {active && (
            <button
              onClick={onFullscreen}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary/20 border border-primary/40 rounded-lg text-primary text-xs font-semibold hover:bg-primary/30 transition"
            >
              <Maximize className="w-3.5 h-3.5" />
              Fullscreen
            </button>
          )}

          {/* Anti-Cheat Overlay */}
          <WebcamMonitor videoRef={videoRef} antiCheatStatus={antiCheatStatus} webcamEnabled={webcamEnabled} />
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-1 bg-muted z-10 relative">
        <div
          className="h-full bg-primary transition-all duration-700"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </>
  );
}
