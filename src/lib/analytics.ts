/**
 * Product analytics for ONE funnel: signup -> first interview -> report
 * (PRD 1.7 activation). Only these four events exist, and each may carry only
 * the listed properties: the allowlist is enforced here, so no call site can
 * send a name, an email, an answer or any other free text, by mistake or on
 * purpose. This file knows nothing about PostHog: the provider plugs the real
 * sender in with setAnalyticsSink, and without a sink every call does nothing.
 */

export type FunnelEvent = "signup_completed" | "interview_started" | "interview_completed" | "report_viewed";

/** The properties each event may carry. Everything else is dropped. */
const ALLOWED_PROPS: Record<FunnelEvent, readonly string[]> = {
  signup_completed: [],
  interview_started: ["difficulty", "duration"],
  interview_completed: ["questionsAnswered"],
  report_viewed: ["scoreBand"],
};

export type EventProps = Record<string, string | number | boolean>;
type Sink = (event: FunnelEvent, props: EventProps) => void;

const MAX_STRING = 40;

/** Keeps only the allowed properties, with short strings, finite numbers and booleans. */
export function sanitizeProps(event: FunnelEvent, props: Record<string, unknown> = {}): EventProps {
  const clean: EventProps = {};
  for (const key of ALLOWED_PROPS[event]) {
    const value = props[key];
    if (typeof value === "string") clean[key] = value.slice(0, MAX_STRING);
    else if (typeof value === "number" && Number.isFinite(value)) clean[key] = value;
    else if (typeof value === "boolean") clean[key] = value;
  }
  return clean;
}

/** A 0-100 score as a coarse band, so analytics never hold exact grades. */
export function scoreBand(score: number): "0-49" | "50-69" | "70-84" | "85-100" {
  return score >= 85 ? "85-100" : score >= 70 ? "70-84" : score >= 50 ? "50-69" : "0-49";
}

let sink: Sink | null = null;
const sentOnce = new Set<string>();

/** Called by AnalyticsProvider when PostHog is configured; null turns tracking off. */
export function setAnalyticsSink(next: Sink | null): void {
  sink = next;
}

export function track(event: FunnelEvent, props?: Record<string, unknown>): void {
  if (!sink) return;
  try {
    sink(event, sanitizeProps(event, props));
  } catch {
    /* analytics must never break the product */
  }
}

/** Like track, but at most once per `id` (a session or report) per browser tab, even across reloads. */
export function trackOnce(event: FunnelEvent, id: string, props?: Record<string, unknown>): void {
  if (!sink) return; // not sent, so not marked as sent either
  const key = `intervr:funnel:${event}:${id}`;
  if (sentOnce.has(key)) return;
  sentOnce.add(key);
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    /* storage unavailable: the in-memory set still prevents repeats */
  }
  track(event, props);
}

/** Tests only. */
export function resetAnalyticsForTests(): void {
  sink = null;
  sentOnce.clear();
}
