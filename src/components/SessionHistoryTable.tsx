"use client";

import { useRouter } from "next/navigation";
import { History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { canResume, normalizeStatus, STATUS_BADGE, STATUS_TONE_CLASS } from "@/lib/interview/status";
import type { HistoryRow } from "@/lib/interview/history";

/** Past interviews with score, report link and resume button. Used on the dashboard and the progress page. */
export default function SessionHistoryTable({ interviews, loading }: { interviews: HistoryRow[]; loading: boolean }) {
  const router = useRouter();
  return (
  <Card className="bg-card/80 border-border shadow-md backdrop-blur-md overflow-hidden relative min-h-[150px] rounded-xl">
    {loading && (
      <div className="absolute inset-0 bg-background/60 backdrop-blur-sm z-10 flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
        <span className="text-sm font-medium text-muted-foreground">
          Loading history...
        </span>
      </div>
    )}
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-left">
        <thead className="text-xs text-muted-foreground uppercase bg-muted/50 border-b border-border">
          <tr>
            <th className="px-6 py-4 font-bold">Date</th>
            <th className="px-6 py-4 font-bold">Type</th>
            <th className="px-6 py-4 font-bold">Persona</th>
            <th className="px-6 py-4 font-bold text-center">Score</th>
            <th className="px-6 py-4 font-bold text-right">Action</th>
          </tr>
        </thead>
        <tbody>
          {!loading &&
            interviews.map((interview) => (
              <tr
                key={interview.id}
                className="border-b border-border/50 last:border-0 hover:bg-muted/50 transition-colors"
              >
                <td className="px-6 py-4 text-muted-foreground font-medium whitespace-nowrap">
                  {interview.date}
                </td>
                <td className="px-6 py-4 text-foreground font-medium">
                  {interview.type}
                </td>
                <td className="px-6 py-4">
                  <Badge
                    variant="outline"
                    className="border-border bg-background text-muted-foreground font-semibold"
                  >
                    {interview.persona}
                  </Badge>
                </td>
                <td className="px-6 py-4 font-black text-center text-base">
                  {interview.status === "completed" ? (
                    <span
                      className={
                        interview.rawScore > 85
                          ? "text-emerald-500"
                          : "text-primary"
                      }
                    >
                      {interview.score}
                    </span>
                  ) : (
                    <Badge
                      variant="outline"
                      className={`${STATUS_TONE_CLASS[STATUS_BADGE[normalizeStatus(interview.status)].tone]} font-semibold`}
                    >
                      {STATUS_BADGE[normalizeStatus(interview.status)].label}
                    </Badge>
                  )}
                </td>
                <td className="px-6 py-4 text-right">
                  {interview.status === "completed" &&
                  interview.reportId ? (
                    <Button
                      variant="default"
                      size="sm"
                      className="h-8 shadow-[0_4px_10px_rgba(249,115,22,0.2)] bg-primary hover:bg-primary/90 text-primary-foreground rounded-full font-bold px-4"
                      onClick={() =>
                        router.push(`/report/${interview.reportId}`)
                      }
                    >
                      View Report
                    </Button>
                  ) : canResume(normalizeStatus(interview.status)) ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 shadow-sm border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted rounded-full font-bold px-4 transition-colors"
                      onClick={() =>
                        router.push(`/interview/${interview.id}`)
                      }
                    >
                      Resume/Retry
                    </Button>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            ))}
          {!loading && interviews.length === 0 && (
            <tr>
              <td colSpan={5} className="px-6 py-12 text-center">
                <div className="flex flex-col items-center justify-center gap-2">
                  <History className="w-8 h-8 text-muted-foreground/50" />
                  <p className="text-muted-foreground font-bold">
                    No interviews completed yet.
                  </p>
                  <p className="text-muted-foreground/70 text-xs font-medium text-balance max-w-sm mt-1">
                    When you complete your first mock interview, your
                    details and report will show up here.
                  </p>
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  </Card>
  );
}
