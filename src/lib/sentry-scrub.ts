/**
 * Keeps personal data out of Sentry (CLAUDE.md: no transcripts, resumes or other
 * personal data in logs; PRD 6). Used as `beforeSend` / `beforeBreadcrumb` in
 * the browser and on the server. Pure and dependency free so it can be tested.
 *
 * What stays: the error, its stack, the method and path of the request and the
 * user's Clerk id. What goes: request bodies, headers, cookies, query strings,
 * every user field except `id`, and console output (it can echo anything).
 */

interface ScrubbableBreadcrumb {
  category?: string;
  data?: Record<string, unknown>;
  message?: string;
}

interface ScrubbableEvent {
  message?: string;
  request?: { url?: string; method?: string };
  user?: { id?: unknown };
  breadcrumbs?: ScrubbableBreadcrumb[];
  extra?: unknown;
}

/** `https://x/y?token=1#a` -> `https://x/y`. Anything that is not a URL is returned without a query part. */
export function stripQuery(url: string): string {
  return url.split("#")[0].split("?")[0];
}

/** Returns the breadcrumb to record, or null to drop it. */
export function scrubBreadcrumb<B extends ScrubbableBreadcrumb>(crumb: B): B | null {
  if (crumb.category === "console") return null; // free text: may contain anything
  if (crumb.category === "fetch" || crumb.category === "xhr") {
    const { method, status_code, url } = (crumb.data ?? {}) as { method?: unknown; status_code?: unknown; url?: unknown };
    return {
      ...crumb,
      data: { method, status_code, ...(typeof url === "string" ? { url: stripQuery(url) } : {}) },
    };
  }
  if (crumb.data && typeof crumb.data.url === "string") {
    return { ...crumb, data: { ...crumb.data, url: stripQuery(crumb.data.url) } };
  }
  return crumb;
}

export function scrubEvent<E extends ScrubbableEvent>(event: E): E {
  const scrubbed = { ...(event as object) } as Record<string, unknown>;

  if (event.request) {
    scrubbed.request = {
      method: event.request.method,
      ...(typeof event.request.url === "string" ? { url: stripQuery(event.request.url) } : {}),
    };
  }
  if (event.user) {
    scrubbed.user = typeof event.user.id === "string" ? { id: event.user.id } : undefined;
  }
  if (event.breadcrumbs) {
    scrubbed.breadcrumbs = event.breadcrumbs.flatMap((b) => {
      const kept = scrubBreadcrumb(b);
      return kept ? [kept] : [];
    });
  }
  delete scrubbed.extra; // arbitrary attached data: nothing we attach is needed to debug
  return scrubbed as unknown as E;
}
