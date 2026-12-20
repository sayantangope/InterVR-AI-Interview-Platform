"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { api } from "@/lib/api-client";
import { KeyRound, Loader2, UserCog } from "lucide-react";

interface AccountFormProps {
  initialName: string;
  email: string;
}

const inputClass =
  "w-full bg-background border border-input rounded-xl px-4 py-3 text-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-ring transition-all";

/** Name and password update. Calls our API, which calls Cognito as the signed-in person. */
export function AccountForm({ initialName, email }: AccountFormProps) {
  const [name, setName] = useState(initialName);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const body: Record<string, string> = {};
    if (name.trim() && name.trim() !== initialName) body.name = name.trim();
    if (newPassword) {
      if (newPassword !== confirm) {
        toast.error("New passwords do not match.");
        return;
      }
      if (!currentPassword) {
        toast.error("Enter your current password.");
        return;
      }
      body.newPassword = newPassword;
      body.currentPassword = currentPassword;
    }
    if (Object.keys(body).length === 0) {
      toast("Nothing to update.");
      return;
    }

    setSaving(true);
    try {
      await api("/me/account", {
        method: "PATCH",
        json: body,
        fallback: "Could not update your account.",
      });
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

      <div className="space-y-4">
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <KeyRound className="w-4 h-4" /> Change password
        </div>
        <input
          type="password"
          aria-label="Current password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          autoComplete="current-password"
          placeholder="Current password"
          className={inputClass}
        />
        <input
          type="password"
          aria-label="New password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          autoComplete="new-password"
          placeholder="New password (8+ characters, upper, lower, number)"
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
