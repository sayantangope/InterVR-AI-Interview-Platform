"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { AuthCard, Field, FormError, FormNotice, SubmitButton } from "./AuthCard";

export function ResetForm({ initialEmail = "", sent = false }: { initialEmail?: string; sent?: boolean }) {
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api("/auth/reset", { method: "POST", json: { email, code, newPassword } });
      window.location.assign(`/login?email=${encodeURIComponent(email)}&reset=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Choose a new password" subtitle="Enter the 6-digit code from your email and a new password.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {sent && <FormNotice message="If that address has an account, a code is on its way." />}
        <FormError message={error} />
        <Field label="Email" id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field
          label="Code"
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        />
        <Field label="New password" id="newPassword" type="password" autoComplete="new-password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
        <p className="text-xs text-muted-foreground">At least 8 characters, with a lowercase letter, an uppercase letter and a number.</p>
        <SubmitButton busy={busy}>Set new password</SubmitButton>
      </form>
    </AuthCard>
  );
}
