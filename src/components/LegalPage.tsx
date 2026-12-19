import type { ReactNode } from "react";

interface LegalPageProps {
  title: string;
  /** The consent version these words belong to (src/modules/consent/schemas.ts). */
  version: string;
  children: ReactNode;
}

/** Shared layout of the privacy policy and terms: a draft banner, a version line and readable prose. */
export function LegalPage({ title, version, children }: LegalPageProps) {
  return (
    <article className="container mx-auto max-w-3xl px-4 py-12 text-foreground">
      <div role="note" className="mb-8 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300">
        <strong>Draft, pending review.</strong> This text has not been reviewed by a lawyer. Items in [square brackets] are placeholders
        to be filled in before launch.
      </div>
      <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Version {version}</p>
      <div className="mt-8 space-y-4 leading-relaxed [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:mt-6 [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-6 [&_a]:text-primary [&_a]:underline [&_table]:w-full [&_table]:text-sm [&_th]:border-b [&_th]:border-border [&_th]:py-2 [&_th]:pr-4 [&_th]:text-left [&_td]:border-b [&_td]:border-border [&_td]:py-2 [&_td]:pr-4 [&_td]:align-top">
        {children}
      </div>
    </article>
  );
}
