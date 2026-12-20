"use client";

import { useState } from "react";
import { api } from "@/lib/api-client";
import { AuthCard, Field, FormError, GoogleButton, SubmitButton } from "./AuthCard";

export function SignupForm({ googleEnabled = false }: { googleEnabled?: boolean }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Use at least 8 characters with a lowercase letter, an uppercase letter and a number.");
      return;
    }
    setBusy(true);
    try {
      await api("/auth/signup", { method: "POST", json: { email, password, ...(name.trim() ? { name: name.trim() } : {}) } });
      window.location.assign(`/verify?email=${encodeURIComponent(email.trim().toLowerCase())}&sent=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Create your account" subtitle="We'll email you a code to confirm your address.">
      {googleEnabled && <GoogleButton />}
      <form onSubmit={submit} className={`space-y-4${googleEnabled ? " mt-4" : ""}`} noValidate>
        <FormError message={error} />
        <Field label="Full name (optional)" id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        <Field label="Email" id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label="Password" id="password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        <p className="text-xs text-muted-foreground">At least 8 characters, with a lowercase letter, an uppercase letter and a number.</p>
        <SubmitButton busy={busy}>Create account</SubmitButton>
      </form>
    </AuthCard>
  );
}
