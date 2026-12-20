import type { ReactNode } from "react";

interface LegalPageProps {
  title: string;
  /** The consent version these words belong to (src/modules/consent/schemas.ts). */
  version: string;
  children: ReactNode;
}

/** Shared layout of the privacy policy and terms: a short project note, a version line and readable prose. */
export function LegalPage({ title, version, children }: LegalPageProps) {
  return (
    <article className="container mx-auto max-w-3xl px-4 py-12 text-foreground">
      <div role="note" className="mb-8 rounded-xl border border-border bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
        InterVR is an independent project, not a company or a commercial service. This page says plainly what it does with your data.
      </div>
      <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">Version {version}</p>
      <div className="mt-8 space-y-4 leading-relaxed [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-bold [&_h3]:mt-6 [&_h3]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-6 [&_a]:text-primary [&_a]:underline [&_table]:w-full [&_table]:text-sm [&_th]:border-b [&_th]:border-border [&_th]:py-2 [&_th]:pr-4 [&_th]:text-left [&_td]:border-b [&_td]:border-border [&_td]:py-2 [&_td]:pr-4 [&_td]:align-top">
        {children}
      </div>
    </article>
  );
}
