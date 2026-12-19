"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api-client";

export type CameraMicConsentState = "loading" | "needed" | "granted";

/**
 * Whether the signed-in user has accepted the current camera and microphone
 * notice (PRD 1.5). Nothing may ask the browser for the camera or microphone
 * until this is "granted". The server decides what counts as current.
 */
export function useCameraMicConsent() {
  const [status, setStatus] = useState<CameraMicConsentState>("loading");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api<{ consents: { camera_mic: { current: boolean } } }>("/me/consents")
      .then((data) => active && setStatus(data.consents.camera_mic.current ? "granted" : "needed"))
      // If we cannot tell, keep asking: never open the camera on a guess.
      .catch(() => active && setStatus("needed"));
    return () => {
      active = false;
    };
  }, []);

  const accept = useCallback(async () => {
    setPending(true);
    setError("");
    try {
      await api("/me/consents", { method: "POST", json: { kind: "camera_mic" }, fallback: "Could not save your choice. Please try again." });
      setStatus("granted");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your choice. Please try again.");
    } finally {
      setPending(false);
    }
  }, []);

  /** The server refused with 403 consent_required: ask again. */
  const require = useCallback(() => setStatus("needed"), []);

  return { status, pending, error, accept, require };
}
