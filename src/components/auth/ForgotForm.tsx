"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { AuthCard, Field, FormError, SubmitButton } from "./AuthCard";

export function ForgotForm({ initialEmail = "" }: { initialEmail?: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api("/auth/forgot", { method: "POST", json: { email } });
      window.location.assign(`/reset?email=${encodeURIComponent(email.trim().toLowerCase())}&sent=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Reset your password" subtitle="Enter your email and we'll send you a code.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <FormError message={error} />
        <Field label="Email" id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <SubmitButton busy={busy}>Send code</SubmitButton>
      </form>
    </AuthCard>
  );
}
