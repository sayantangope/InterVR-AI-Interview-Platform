import { api } from "@/lib/api-client";

export interface ReportStatus {
  status: string;
  reportId: string | null;
  /** Which pipeline step is running ("scoring", "integrity", "writing", "saving"), if known. */
  step?: string | null;
}

interface PollOptions {
  signal?: AbortSignal;
  /** Called whenever the server reports a different pipeline step. */
  onProgress?: (step: string) => void;
  intervalMs?: number;
  timeoutMs?: number;
  fetchStatus?: (sessionId: string) => Promise<ReportStatus>;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const MAX_TRANSIENT_ERRORS = 3;

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    }, { once: true });
  });
}

/** Polls GET /sessions/{id}/status until the report exists. Resolves with its id. */
export async function waitForReport(sessionId: string, opts: PollOptions = {}): Promise<string> {
  const {
    signal,
    onProgress,
    intervalMs = 3000,
    timeoutMs = 180_000,
    fetchStatus = (id) => api<ReportStatus>(`/sessions/${id}/status`, { signal }),
    sleep = defaultSleep,
  } = opts;
  let waited = 0;
  let transient = 0;
  let lastStep: string | null = null;
  for (;;) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    try {
      const s = await fetchStatus(sessionId);
      transient = 0;
      if (s.step && s.step !== lastStep) onProgress?.((lastStep = s.step));
      if (s.status === "completed" && s.reportId) return s.reportId;
      if (s.status === "report_failed") throw new Error("We couldn't generate your report. Please try again.");
      if (s.status === "abandoned") throw new Error("This interview was abandoned.");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw err;
      const fatal = err instanceof Error && /generate your report|abandoned/.test(err.message);
      if (fatal || ++transient >= MAX_TRANSIENT_ERRORS) throw err;
    }
    if (waited >= timeoutMs) throw new Error("Your report is taking longer than usual. Please try again in a minute.");
    await sleep(intervalMs, signal);
    waited += intervalMs;
  }
}
