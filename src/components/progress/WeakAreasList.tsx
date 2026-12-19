"use client";

import { useRouter } from "next/navigation";
import { Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { practiceHref, type WeakArea } from "@/lib/progress";

/** Lowest-scoring topic and category pairs from the last 5 interviews, each with a "Practise this next" button. */
export default function WeakAreasList({ areas }: { areas: WeakArea[] }) {
  const router = useRouter();

  if (areas.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Complete a few interviews to see where you can improve. A weak area needs at least two graded answers.
      </p>
    );
  }

  return (
    <ul className="space-y-4">
      {areas.map((a) => (
        <li key={`${a.topic}|${a.category}`} className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="min-w-0 flex-1 basis-56 space-y-2">
            <p className="text-sm font-semibold text-foreground">
              {a.topic} <span className="font-normal text-muted-foreground">· {a.category}</span>
            </p>
            <Progress
              value={a.averageScore * 10}
              aria-label={`${a.topic} ${a.category}: ${a.averageScore} out of 10`}
              className="h-1.5 bg-muted [&>div]:bg-primary"
            />
            <p className="text-xs text-muted-foreground">
              {a.averageScore}/10 over {a.answers} {a.answers === 1 ? "answer" : "answers"} in {a.sessionCount}{" "}
              {a.sessionCount === 1 ? "interview" : "interviews"}
            </p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => router.push(practiceHref(a.practice))}
            aria-label={`Practise ${a.topic} ${a.category} next`}
            className="rounded-full font-bold px-4"
          >
            <Target className="h-4 w-4" aria-hidden="true" />
            Practise this next
          </Button>
        </li>
      ))}
    </ul>
  );
}
