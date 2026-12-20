"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { AuthCard, Field, FormError, FormNotice, SubmitButton } from "./AuthCard";

export function VerifyForm({ initialEmail = "", sent = false }: { initialEmail?: string; sent?: boolean }) {
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(sent ? "We sent a 6-digit code to your email." : "");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await api("/auth/confirm", { method: "POST", json: { email, code } });
      window.location.assign(`/login?email=${encodeURIComponent(email)}&verified=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  async function resend() {
    setError("");
    try {
      await api("/auth/resend", { method: "POST", json: { email } });
      setNotice("If that address has an account waiting to be confirmed, a new code is on its way.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  }

  return (
    <AuthCard title="Check your email" subtitle="Enter the 6-digit code we sent you to confirm your address.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <FormNotice message={notice} />
        <FormError message={error} />
        <Field label="Email" id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field
          label="Confirmation code"
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        />
        <SubmitButton busy={busy}>Confirm email</SubmitButton>
        <button type="button" onClick={resend} className="w-full text-sm font-semibold text-primary hover:text-primary/80">
          Send a new code
        </button>
      </form>
    </AuthCard>
  );
}
