"use client";

import { useState } from "react";
import Link from "next/link";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { plotPoints, type TopicTrend } from "@/lib/progress";

const W = 600;
const H = 240;
const PAD = { left: 36, right: 16, top: 16, bottom: 28 };
const GRID = [0, 25, 50, 75, 100];

const dateLabel = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Report score over time for one topic at a time. Each point links to its report. */
export default function TopicTrendChart({ topics }: { topics: TopicTrend[] }) {
  const [selected, setSelected] = useState(topics[0]?.topic ?? "");
  const trend = topics.find((t) => t.topic === selected) ?? topics[0];

  if (!trend) {
    return <p className="text-sm text-muted-foreground">Finish an interview to see how your scores change over time.</p>;
  }

  const plotted = plotPoints(trend.points, W, H, PAD);
  const line = plotted.map((p) => `${p.x},${p.y}`).join(" ");
  const y = (score: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - score / 100);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <label id="trend-topic-label" className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Topic
          </label>
          <Select value={trend.topic} onValueChange={setSelected}>
            <SelectTrigger aria-labelledby="trend-topic-label" className="w-56 bg-background border border-input text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {topics.map((t) => (
                <SelectItem key={t.topic} value={t.topic}>
                  {t.topic}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <p className="text-sm text-muted-foreground">
          Average <span className="font-bold text-foreground">{trend.average}%</span> over {trend.count}{" "}
          {trend.count === 1 ? "interview" : "interviews"}
        </p>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Score trend for ${trend.topic}`} className="w-full h-auto">
        {GRID.map((g) => (
          <g key={g}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(g)} y2={y(g)} className="stroke-border" strokeDasharray={g === 0 ? undefined : "3 4"} />
            <text x={PAD.left - 6} y={y(g) + 4} textAnchor="end" className="fill-muted-foreground text-[10px]">
              {g}
            </text>
          </g>
        ))}
        {plotted.length > 1 && <polyline points={line} fill="none" className="stroke-primary" strokeWidth={2} strokeLinejoin="round" />}
        {plotted.map((p, i) => (
          <g key={p.reportId}>
            <Link
              href={`/report/${p.reportId}`}
              aria-label={`${dateLabel(p.at)}: ${p.score}%. Open report`}
              className="outline-none [&:focus-visible_circle]:stroke-ring [&:focus-visible_circle]:stroke-[3]"
            >
              <circle cx={p.x} cy={p.y} r={5} className="fill-primary stroke-background" strokeWidth={2}>
                <title>{`${dateLabel(p.at)}: ${p.score}%`}</title>
              </circle>
            </Link>
            {(i === 0 || i === plotted.length - 1 || plotted.length <= 6) && (
              <text x={p.x} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[10px]">
                {dateLabel(p.at)}
              </text>
            )}
          </g>
        ))}
      </svg>

      <table className="sr-only">
        <caption>Scores for {trend.topic}</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Score</th>
          </tr>
        </thead>
        <tbody>
          {trend.points.map((p) => (
            <tr key={p.reportId}>
              <td>{dateLabel(p.at)}</td>
              <td>{p.score}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
