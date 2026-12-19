/**
 * Browser helper for the /api/v1 JSON API (PRD 5). Success bodies are
 * `{ data }` and failures `{ error: { code, message, retryable } }`; this
 * unwraps the first and turns the second into an ApiError whose `message` is
 * the server's user-friendly text, so callers can show it as is.
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

interface Options extends Omit<RequestInit, "body"> {
  /** JSON request body (sets the Content-Type header). */
  json?: unknown;
  /** Raw request body, e.g. FormData. */
  body?: BodyInit | null;
  /** Message to use when the server did not send one. */
  fallback?: string;
}

/** Builds an ApiError from a failed response (also for non-envelope bodies, like an S3 error). */
export async function readApiError(res: Response, fallback = "Something went wrong. Please try again."): Promise<ApiError> {
  const body = (await res.json().catch(() => null)) as { error?: { code?: unknown; message?: unknown; retryable?: unknown } } | null;
  const error = body?.error;
  return new ApiError(
    res.status,
    typeof error?.code === "string" ? error.code : "unknown",
    typeof error?.message === "string" ? error.message : fallback,
    error?.retryable === true,
  );
}

/** Calls `/api/v1<path>`; returns the raw Response (e.g. an audio stream) or throws ApiError. */
export async function apiRaw(path: string, { json, fallback, headers, body, ...init }: Options = {}): Promise<Response> {
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    headers: json !== undefined ? { "Content-Type": "application/json", ...headers } : headers,
    body: json !== undefined ? JSON.stringify(json) : body,
  });
  if (!res.ok) throw await readApiError(res, fallback);
  return res;
}

/** Calls `/api/v1<path>` and returns the unwrapped `data`, or throws ApiError. */
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const res = await apiRaw(path, options);
  if (res.status === 204) return undefined as T;
  return ((await res.json()) as { data: T }).data;
}
