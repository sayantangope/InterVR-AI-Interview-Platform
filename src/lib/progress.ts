import type { SessionListItem } from "./interview/history";

/** What `GET /api/v1/me/progress` returns. */
export interface TrendPoint {
  at: string; // ISO date
  score: number; // report score, 0-100
  reportId: string;
}

export interface TopicTrend {
  topic: string;
  average: number;
  count: number;
  points: TrendPoint[]; // oldest first
}

export interface WeakArea {
  topic: string;
  category: string;
  averageScore: number; // 0-10
  answers: number;
  sessionCount: number;
  practice: { topics: string[]; difficulty: string };
}

export interface Progress {
  topics: TopicTrend[];
  weakAreas: WeakArea[];
  history: SessionListItem[];
}

export interface PlottedPoint extends TrendPoint {
  x: number;
  y: number;
}

/**
 * Pixel positions for a score chart: points are spread evenly left to right
 * (one per interview, oldest first) and scores 0-100 map bottom to top.
 * A single point sits in the middle.
 */
export function plotPoints(points: TrendPoint[], width: number, height: number, pad: { left: number; right: number; top: number; bottom: number }): PlottedPoint[] {
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  return points.map((p, i) => ({
    ...p,
    x: pad.left + (points.length === 1 ? innerW / 2 : (innerW * i) / (points.length - 1)),
    y: pad.top + innerH * (1 - Math.min(100, Math.max(0, p.score)) / 100),
  }));
}

/** Link to the dashboard with the interview setup pre-filled for a weak area. */
export function practiceHref(practice: { topics: string[]; difficulty: string }): string {
  return `/dashboard?${new URLSearchParams({ topics: practice.topics.join(","), difficulty: practice.difficulty })}`;
}
