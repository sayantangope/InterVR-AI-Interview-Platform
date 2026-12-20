import type { ReactNode } from "react";

/** The card every sign-in page sits in (same look as before: rounded card, border, translucent background). */
export function AuthPage({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex-1 flex items-center justify-center py-12 px-4 relative overflow-hidden bg-background">
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-primary/10 rounded-full blur-[100px] pointer-events-none" />
      <div className="relative z-10 flex flex-col items-center gap-4 w-full max-w-md">
        {children}
        {footer && <p className="text-sm text-muted-foreground text-center">{footer}</p>}
      </div>
    </div>
  );
}

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="w-full bg-background/70 border border-border rounded-3xl p-8 shadow-xl">
      <h1 className="text-2xl font-bold text-foreground">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      <div className="mt-6">{children}</div>
    </div>
  );
}

export function Field({ label, id, ...input }: { label: string; id: string } & React.ComponentProps<"input">) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-foreground">
        {label}
      </label>
      <input
        id={id}
        name={id}
        className="h-11 w-full rounded-xl border border-input bg-transparent px-3 text-base outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30"
        {...input}
      />
    </div>
  );
}

export function FormError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      {message}
    </p>
  );
}

export function FormNotice({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="status" className="rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground">
      {message}
    </p>
  );
}

/** "Continue with Google": a plain link, so it works without JavaScript. The server starts the OAuth flow. */
export function GoogleButton({ next = "/dashboard" }: { next?: string }) {
  return (
    <div className="space-y-4">
      <a
        href={`/api/v1/auth/google?next=${encodeURIComponent(next)}`}
        className="flex w-full items-center justify-center gap-3 rounded-xl border border-input bg-background py-3 font-semibold text-foreground shadow-sm transition hover:bg-muted"
      >
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
          <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" />
          <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
        </svg>
        Continue with Google
      </a>
      <div className="flex items-center gap-3 text-xs uppercase tracking-wider text-muted-foreground" role="separator">
        <span className="h-px flex-1 bg-border" /> or <span className="h-px flex-1 bg-border" />
      </div>
    </div>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className="w-full rounded-xl bg-primary py-3 font-bold text-primary-foreground shadow-md transition hover:bg-primary/90 disabled:opacity-60"
    >
      {busy ? "Please wait…" : children}
    </button>
  );
}
