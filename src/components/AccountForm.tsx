"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { KeyRound, Loader2, UserCog } from "lucide-react";

interface AccountFormProps {
  initialName: string;
  initialUsername: string | null;
  initialPasswordEnabled: boolean;
  email: string;
}

const inputClass =
  "w-full bg-background border border-input rounded-xl px-4 py-3 text-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-ring transition-all";

/** Username / password update. Calls our API, which calls Clerk's backend API. */
export function AccountForm({ initialName, initialUsername, initialPasswordEnabled, email }: AccountFormProps) {
  const [name, setName] = useState(initialName);
  const [username, setUsername] = useState(initialUsername ?? "");
  const [passwordEnabled, setPasswordEnabled] = useState(initialPasswordEnabled);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: Record<string, string> = {};
    if (name.trim() && name.trim() !== initialName) body.name = name.trim();
    if (username.trim() && username.trim() !== (initialUsername ?? "")) body.username = username.trim();
    if (newPassword) {
      if (newPassword !== confirm) {
        toast.error("New passwords do not match.");
        return;
      }
      body.newPassword = newPassword;
      if (passwordEnabled) body.currentPassword = currentPassword;
    }
    if (Object.keys(body).length === 0) {
      toast("Nothing to update.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/me/account", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Could not update your account.");
      setPasswordEnabled(Boolean(data.passwordEnabled));
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
      toast.success("Account updated.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update your account.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={onSubmit}
      className="w-full max-w-3xl mx-auto mt-8 bg-card border border-border rounded-3xl p-8 md:p-10 shadow-xl space-y-6"
    >
      <div className="flex items-center gap-3 border-b border-border pb-2">
        <UserCog className="w-5 h-5 text-primary" />
        <h3 className="text-lg font-semibold text-foreground">Account</h3>
      </div>

      <div>
        <label htmlFor="account-email" className="block text-sm font-medium text-muted-foreground mb-2">
          Email
        </label>
        <input id="account-email" value={email} disabled className={`${inputClass} opacity-60`} />
      </div>

      <div>
        <label htmlFor="account-name" className="block text-sm font-medium text-muted-foreground mb-2">
          Full name
        </label>
        <input
          id="account-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="account-username" className="block text-sm font-medium text-muted-foreground mb-2">
          Username
        </label>
        <input
          id="account-username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          placeholder="your_username"
          className={inputClass}
        />
      </div>

      <div className="space-y-4">
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <KeyRound className="w-4 h-4" /> {passwordEnabled ? "Change password" : "Set a password"}
        </div>
        {passwordEnabled && (
          <input
            type="password"
            aria-label="Current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
            placeholder="Current password"
            className={inputClass}
          />
        )}
        <input
          type="password"
          aria-label="New password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          autoComplete="new-password"
          placeholder="New password (min 8 characters)"
          className={inputClass}
        />
        <input
          type="password"
          aria-label="Confirm new password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          autoComplete="new-password"
          placeholder="Confirm new password"
          className={inputClass}
        />
      </div>

      <button
        type="submit"
        disabled={saving}
        className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-primary hover:bg-primary/90 text-primary-foreground font-bold rounded-xl transition-all disabled:opacity-70 disabled:cursor-not-allowed"
      >
        {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : "Update account"}
      </button>
    </form>
  );
}
