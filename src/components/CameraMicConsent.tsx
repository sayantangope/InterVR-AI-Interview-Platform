"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Camera, Mic, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

interface CameraMicConsentProps {
  onAccept: () => void;
  /** Optional "Not now" action (e.g. back to the dashboard). Hidden when absent. */
  onDecline?: () => void;
  declineLabel?: string;
  pending?: boolean;
  error?: string;
}

/**
 * The notice shown before the app asks the browser for camera or microphone
 * access (PRD 1.5). It is a plain card, not a modal: it replaces the part of
 * the page that would use the devices.
 */
export function CameraMicConsent({ onAccept, onDecline, declineLabel = "Not now", pending = false, error = "" }: CameraMicConsentProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  return (
    <section aria-labelledby="camera-mic-consent-title" className="rounded-2xl border border-border bg-card p-6 text-left space-y-4 max-w-xl mx-auto">
      <div className="flex items-center gap-3">
        <ShieldCheck className="w-6 h-6 text-primary shrink-0" aria-hidden="true" />
        <h2 id="camera-mic-consent-title" ref={heading} tabIndex={-1} className="text-lg font-bold text-foreground outline-none">
          Before we use your camera and microphone
        </h2>
      </div>
      <ul className="space-y-3 text-sm text-muted-foreground">
        <li className="flex gap-3">
          <Mic className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden="true" />
          <span>
            <strong className="text-foreground">Microphone:</strong> your spoken answers are recorded and sent to our speech-to-text provider
            (AssemblyAI) to be turned into text, which the AI then grades. You can type your answers instead.
          </span>
        </li>
        <li className="flex gap-3">
          <Camera className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden="true" />
          <span>
            <strong className="text-foreground">Camera:</strong> used during the interview to check that you are looking at the screen. The
            analysis runs in your browser; the video is not uploaded or stored. Only short flags (for example &quot;looked away&quot;) are kept
            with your report as indicators for you to review, never as an automatic fail.
          </span>
        </li>
        <li>
          You can say no and still use the rest of InterVR. Details, retention and your rights to export or delete your data are in the{" "}
          <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline underline-offset-2">
            Privacy Policy
          </Link>
          .
        </li>
      </ul>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={onAccept} disabled={pending}>
          {pending ? "Saving…" : "I agree"}
        </Button>
        {onDecline && (
          <Button type="button" variant="outline" onClick={onDecline} disabled={pending}>
            {declineLabel}
          </Button>
        )}
      </div>
    </section>
  );
}
