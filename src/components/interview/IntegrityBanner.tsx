import { Activity, AlertTriangle } from "lucide-react";
import type { BrowserAntiCheatEvent, BrowserAntiCheatStatus } from "@/hooks/useBrowserAntiCheat";

/** Red warning shown for 5 s after a tab switch, blur or paste. */
export function IntegrityWarning({ status }: { status: BrowserAntiCheatStatus }) {
  if (!status.showWarning) return null;
  return (
    <div className="w-full flex items-start gap-3 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-xl">
      <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
      <div className="flex flex-col gap-0.5">
        <span className="text-red-400 text-sm font-semibold">Integrity Warning</span>
        <span className="text-red-400/80 text-xs">
          {status.tabSwitchCount > 0 && `Tab switched ${status.tabSwitchCount}×. `}
          {status.pasteCount > 0 && `Paste detected ${status.pasteCount}×. `}
          This activity has been logged.
        </span>
      </div>
    </div>
  );
}

/** The latest eight browser-activity events, newest first. */
export function ActivityLog({ events }: { events: BrowserAntiCheatEvent[] }) {
  if (events.length === 0) return null;
  return (
    <div className="w-full bg-card/60 border border-border shadow-sm rounded-xl overflow-hidden">
      <div className="px-3 py-2 border-b border-border flex items-center gap-2 bg-muted/50">
        <Activity className="w-3.5 h-3.5 text-muted-foreground" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Activity Log</span>
      </div>
      <ul className="divide-y divide-border max-h-32 overflow-y-auto">
        {[...events].reverse().slice(0, 8).map((event, i) => (
          <li key={i} className="flex items-center justify-between px-3 py-1.5 hover:bg-muted/50 transition-colors">
            <div className="flex items-center gap-2">
              <span className={`inline-block w-1.5 h-1.5 rounded-full ${event.type === "tab_hidden" || event.type === "window_blur" ? "bg-red-500" :
                  event.type === "paste" ? "bg-orange-500" :
                    "bg-emerald-500"
                }`} />
              <span className="text-xs text-muted-foreground font-medium">
                {event.type === "tab_hidden" && "Tab switched away"}
                {event.type === "tab_visible" && "Returned to tab"}
                {event.type === "window_blur" && "Window lost focus"}
                {event.type === "window_focus" && "Window focused"}
                {event.type === "paste" && `Pasted text`}
              </span>
            </div>
            <span className="text-[10px] text-muted-foreground font-mono tabular-nums">
              {new Date(event.timestamp).toLocaleTimeString("en-US", {
                hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit"
              })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
