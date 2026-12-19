"use client";

import { useState } from "react";
import Link from "next/link";
import { useClerk } from "@clerk/nextjs";
import toast from "react-hot-toast";
import { Download, Loader2, ShieldCheck, Trash2 } from "lucide-react";
import { api, apiRaw } from "@/lib/api-client";
import { filenameFromDisposition } from "@/lib/download";

const CONFIRM_WORD = "DELETE";

/** Profile page: download everything we hold about you, or delete the account (PRD 1.5). */
export function PrivacyDataCard() {
  const { signOut } = useClerk();
  const [downloading, setDownloading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);

  const download = async () => {
    setDownloading(true);
    try {
      const res = await apiRaw("/me/export", { fallback: "Could not prepare your data. Please try again." });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filenameFromDisposition(res.headers.get("content-disposition"), "intervr-export.json");
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("Your data was downloaded.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not prepare your data. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  const deleteAccount = async () => {
    setDeleting(true);
    try {
      await api("/me", { method: "DELETE", json: { confirm: CONFIRM_WORD }, fallback: "Could not delete your account. Please try again." });
      setDeleted(true);
      await signOut({ redirectUrl: "/" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete your account. Please try again.");
      setDeleting(false);
    }
  };

  return (
    <section
      aria-labelledby="privacy-data-title"
      className="w-full max-w-3xl mx-auto mt-8 bg-card border border-border rounded-3xl p-8 md:p-10 shadow-xl space-y-6"
    >
      <div className="flex items-center gap-3 border-b border-border pb-2">
        <ShieldCheck className="w-5 h-5 text-primary" aria-hidden="true" />
        <h3 id="privacy-data-title" className="text-lg font-semibold text-foreground">
          Privacy &amp; data
        </h3>
      </div>

      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Download a copy of everything we hold about you (profile, resume details, interviews, reports and consents) as a JSON file. See our{" "}
          <Link href="/privacy" className="font-semibold text-primary underline underline-offset-2">
            Privacy Policy
          </Link>
          .
        </p>
        <button
          type="button"
          onClick={() => void download()}
          disabled={downloading || deleting}
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-muted transition disabled:opacity-60"
        >
          {downloading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Download className="w-4 h-4" aria-hidden="true" />}
          {downloading ? "Preparing…" : "Download my data"}
        </button>
      </div>

      <div className="space-y-3 border-t border-border pt-6">
        <h4 className="text-sm font-semibold text-destructive">Delete account</h4>
        {deleted ? (
          <p role="status" className="text-sm text-muted-foreground">
            Your account and data were deleted. Signing you out…
          </p>
        ) : !confirming ? (
          <>
            <p className="text-sm text-muted-foreground">
              Permanently deletes your account, profile, resume files, interviews and reports. This cannot be undone.
            </p>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-destructive/50 px-4 py-2.5 text-sm font-semibold text-destructive hover:bg-destructive/10 transition"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              Delete account…
            </button>
          </>
        ) : (
          <div className="space-y-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4">
            <p className="text-sm text-foreground">
              This permanently deletes your account and all your data. You may want to download your data first. To confirm, type{" "}
              <strong>{CONFIRM_WORD}</strong>.
            </p>
            <input
              aria-label={`Type ${CONFIRM_WORD} to confirm`}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              autoFocus
              disabled={deleting}
              className="w-full bg-background border border-input rounded-xl px-4 py-3 text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void deleteAccount()}
                disabled={typed !== CONFIRM_WORD || deleting}
                className="inline-flex items-center gap-2 rounded-xl bg-destructive px-4 py-2.5 text-sm font-semibold text-white hover:bg-destructive/90 transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                {deleting ? "Deleting…" : "Permanently delete my account"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  setTyped("");
                }}
                disabled={deleting}
                className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-foreground hover:bg-muted transition disabled:opacity-60"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
