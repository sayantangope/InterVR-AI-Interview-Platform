"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import SessionHistoryTable from "@/components/SessionHistoryTable";
import TopicTrendChart from "@/components/progress/TopicTrendChart";
import WeakAreasList from "@/components/progress/WeakAreasList";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api, ApiError } from "@/lib/api-client";
import { toHistoryRows } from "@/lib/interview/history";
import type { Progress } from "@/lib/progress";

export default function ProgressPage() {
  const router = useRouter();
  const [progress, setProgress] = useState<Progress | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api<Progress>("/me/progress")
      .then((data) => {
        if (active) setProgress(data);
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) return router.push("/login");
        toast.error("Failed to load your progress");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  return (
    <div className="relative min-h-screen bg-background text-foreground">
      <div className="relative p-4 md:p-8 space-y-8 max-w-7xl mx-auto w-full">
        <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight">Your progress</h1>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="bg-card/80 border-border shadow-md backdrop-blur-md rounded-xl">
            <CardHeader>
              <CardTitle>Score trend</CardTitle>
              <CardDescription>Report score per topic, oldest to newest. Select a point to open its report.</CardDescription>
            </CardHeader>
            <CardContent aria-busy={loading}>
              {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : <TopicTrendChart topics={progress?.topics ?? []} />}
            </CardContent>
          </Card>

          <Card className="bg-card/80 border-border shadow-md backdrop-blur-md rounded-xl">
            <CardHeader>
              <CardTitle>Weak areas</CardTitle>
              <CardDescription>Your lowest-scoring topics and question types over your last 5 interviews.</CardDescription>
            </CardHeader>
            <CardContent aria-busy={loading}>
              {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : <WeakAreasList areas={progress?.weakAreas ?? []} />}
            </CardContent>
          </Card>
        </div>

        <div>
          <h2 className="text-lg font-bold mb-4 tracking-tight">History</h2>
          <SessionHistoryTable interviews={toHistoryRows(progress?.history ?? [])} loading={loading} />
        </div>
      </div>
    </div>
  );
}
