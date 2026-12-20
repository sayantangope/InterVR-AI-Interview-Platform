"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, api } from "@/lib/api-client";
import { AuthCard, Field, FormError, FormNotice, GoogleButton, SubmitButton } from "./AuthCard";

export function LoginForm({
  next,
  initialEmail = "",
  notice = "",
  initialError = "",
  googleEnabled = false,
}: {
  next: string;
  initialEmail?: string;
  notice?: string;
  initialError?: string;
  googleEnabled?: boolean;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await api("/auth/login", { method: "POST", json: { email, password } });
      window.location.assign(next); // a full load so the server sees the new cookies
    } catch (err) {
      if (err instanceof ApiError && err.code === "email_not_verified") {
        await api("/auth/resend", { method: "POST", json: { email } }).catch(() => {});
        window.location.assign(`/verify?email=${encodeURIComponent(email)}&sent=1`);
        return;
      }
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Welcome back" subtitle="Sign in to continue your interview practice.">
      {googleEnabled && <GoogleButton next={next} />}
      <form onSubmit={submit} className={`space-y-4${googleEnabled ? " mt-4" : ""}`} noValidate>
        <FormNotice message={notice} />
        <FormError message={error} />
        <Field label="Email" id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field label="Password" id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <div className="text-right text-sm">
          <Link href={`/forgot?email=${encodeURIComponent(email)}`} className="text-primary font-semibold hover:text-primary/80">
            Forgot password?
          </Link>
        </div>
        <SubmitButton busy={busy}>Sign in</SubmitButton>
      </form>
    </AuthCard>
  );
}
