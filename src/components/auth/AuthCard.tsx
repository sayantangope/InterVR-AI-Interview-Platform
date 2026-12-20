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
