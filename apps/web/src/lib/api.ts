import { API_PREFIX, CSRF_COOKIE, CSRF_HEADER, type ApiError, type ApiErrorCode, type CsrfDto } from "@vc/shared";

/**
 * Typed fetch helper for client code.
 * - Always calls the same origin (`/api/v1/...`), which Next rewrites to the API, so httpOnly cookies work.
 * - Parses the shared ApiError shape into ApiRequestError (with `fields` for forms).
 * - Reports slow requests (Render free tier cold start: 30–60 s) so the UI can say "Waking up the server…".
 */

export type ClientErrorCode = ApiErrorCode | "NETWORK" | "TIMEOUT" | "ABORTED" | "UNKNOWN";

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: ClientErrorCode;
  readonly fields?: Record<string, string>;
  /** Seconds from the Retry-After header (429), when the API sent one. */
  readonly retryAfterSec?: number;

  constructor(
    status: number,
    code: ClientErrorCode,
    message: string,
    fields?: Record<string, string>,
    retryAfterSec?: number,
  ) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.retryAfterSec = retryAfterSec;
  }
}

export const isApiRequestError = (e: unknown): e is ApiRequestError => e instanceof ApiRequestError;

/** Delay after which a request counts as "slow" (server probably waking up). */
export const SLOW_REQUEST_MS = 4000;
/** Cold start can take up to ~60 s, so give up only after 75 s. */
export const DEFAULT_TIMEOUT_MS = 75_000;

/*
 * CSRF (double-submit cookie, names from @vc/shared). The API enforces it on every POST/PUT/PATCH/DELETE,
 * including public forms. Unsafe requests send the `vc_csrf` cookie value in `x-csrf-token`; when there is
 * no cookie yet we first call GET /auth/csrf (sets the cookie). If the API still answers 403 CSRF_FAILED
 * (cookie expired/rotated) we fetch a fresh token and retry the request once.
 */
export { CSRF_COOKIE, CSRF_HEADER };

/** Last token returned by GET /auth/csrf (fallback if the cookie cannot be read). */
let csrfToken: string | undefined;
let csrfPending: Promise<string | undefined> | null = null;

/** Gets a fresh CSRF token (sets the cookie). Concurrent callers share one request. Never throws. */
export function refreshCsrfToken(): Promise<string | undefined> {
  csrfPending ??= fetch(apiUrl("/auth/csrf"), { credentials: "include", headers: { Accept: "application/json" } })
    .then(async (res) => {
      if (!res.ok) return undefined;
      const body = (await res.json().catch(() => null)) as Partial<CsrfDto> | null;
      csrfToken = typeof body?.csrfToken === "string" ? body.csrfToken : readCookie(CSRF_COOKIE);
      return csrfToken;
    })
    .catch(() => undefined)
    .finally(() => {
      csrfPending = null;
    });
  return csrfPending;
}

/** Test helper: forget the in-memory token. */
export function resetCsrfTokenForTests() {
  csrfToken = undefined;
  csrfPending = null;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const STATUS_CODE: Record<number, ApiErrorCode> = {
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  415: "UNSUPPORTED_MEDIA",
  422: "VALIDATION_FAILED",
  429: "RATE_LIMITED",
};

const FRIENDLY: Partial<Record<ClientErrorCode, string>> = {
  NETWORK: "Could not reach the server. Please check your internet connection and try again.",
  TIMEOUT: "The server is taking too long to respond. Please try again in a minute.",
  RATE_LIMITED: "Too many attempts. Please wait a little and try again.",
  INTERNAL: "Something went wrong on our side. Please try again.",
  UNKNOWN: "Something went wrong. Please try again.",
};

/* ---------- "server waking up" store (shared by all requests) ---------- */

let slowCount = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const serverWaking = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  /** True while at least one request has been pending longer than SLOW_REQUEST_MS. */
  get: () => slowCount > 0,
  getServer: () => false,
};

/* ---------- request ---------- */

export interface ApiOptions extends Omit<RequestInit, "body" | "signal"> {
  /** Plain object → JSON. FormData / Blob / string are sent as-is. */
  body?: unknown;
  /** Query string values; undefined values are skipped. */
  query?: Record<string, string | number | boolean | undefined>;
  signal?: AbortSignal;
  /** Called with true when the request becomes slow, and false when it settles (only if it was slow). */
  onSlow?: (slow: boolean) => void;
  slowAfterMs?: number;
  timeoutMs?: number;
}

function readCookie(name: string): string | undefined {
  if (typeof document === "undefined") return undefined;
  const hit = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : undefined;
}

export function apiUrl(path: string, query?: ApiOptions["query"]): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  let url = `${API_PREFIX}${clean}`;
  if (query) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined) qs.append(k, String(v));
    const s = qs.toString();
    if (s) url += `${url.includes("?") ? "&" : "?"}${s}`;
  }
  return url;
}

function isApiErrorBody(x: unknown): x is ApiError {
  if (typeof x !== "object" || x === null || !("error" in x)) return false;
  const err = (x as { error: unknown }).error;
  return typeof err === "object" && err !== null && typeof (err as { message?: unknown }).message === "string";
}

/** Turn a non-OK response into an ApiRequestError. Exported for tests and custom callers. */
export async function toApiError(res: Response): Promise<ApiRequestError> {
  const retryRaw = Number(res.headers.get("retry-after"));
  const retryAfterSec = Number.isFinite(retryRaw) && retryRaw > 0 ? Math.ceil(retryRaw) : undefined;
  let body: unknown = undefined;
  try {
    const text = await res.text();
    body = text ? JSON.parse(text) : undefined;
  } catch {
    body = undefined;
  }
  if (isApiErrorBody(body)) {
    const { code, message, fields } = body.error;
    return new ApiRequestError(res.status, code ?? STATUS_CODE[res.status] ?? "UNKNOWN", message, fields, retryAfterSec);
  }
  const code: ClientErrorCode = STATUS_CODE[res.status] ?? (res.status >= 500 ? "INTERNAL" : "UNKNOWN");
  return new ApiRequestError(res.status, code, FRIENDLY[code] ?? res.statusText ?? "Request failed", undefined, retryAfterSec);
}

export async function api<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  const {
    body,
    query,
    headers: extraHeaders,
    method: rawMethod,
    signal,
    onSlow,
    slowAfterMs = SLOW_REQUEST_MS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    ...init
  } = options;
  const method = (rawMethod ?? (body === undefined ? "GET" : "POST")).toUpperCase();

  const headers = new Headers(extraHeaders);
  headers.set("Accept", "application/json");
  let payload: BodyInit | undefined;
  if (body !== undefined) {
    if (body instanceof FormData || body instanceof Blob || typeof body === "string" || body instanceof URLSearchParams) {
      payload = body;
    } else {
      headers.set("Content-Type", "application/json");
      payload = JSON.stringify(body);
    }
  }
  const unsafe = !SAFE_METHODS.has(method);
  const setCsrf = (preferred?: string) => {
    const token = preferred ?? readCookie(CSRF_COOKIE) ?? csrfToken;
    if (token) headers.set(CSRF_HEADER, token);
  };

  const controller = new AbortController();
  let timedOut = false;
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);
  if (signal?.aborted) controller.abort();
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let slow = false;
  const slowTimer = setTimeout(() => {
    slow = true;
    slowCount++;
    emit();
    onSlow?.(true);
  }, slowAfterMs);

  try {
    const send = async (): Promise<Response> => {
      try {
        return await fetch(apiUrl(path, query), {
          ...init,
          method,
          headers,
          body: payload,
          credentials: "include",
          signal: controller.signal,
        });
      } catch {
        if (timedOut) throw new ApiRequestError(0, "TIMEOUT", FRIENDLY.TIMEOUT!);
        if (controller.signal.aborted) throw new ApiRequestError(0, "ABORTED", "Request was cancelled");
        throw new ApiRequestError(0, "NETWORK", FRIENDLY.NETWORK!);
      }
    };

    if (unsafe) {
      // First unsafe request in this browser: get the CSRF cookie before sending.
      setCsrf(readCookie(CSRF_COOKIE) || csrfToken ? undefined : await refreshCsrfToken());
    }

    let res = await send();
    if (!res.ok) {
      const err = await toApiError(res);
      // Expired/rotated CSRF cookie: get a fresh token and retry once.
      const fresh = unsafe && err.code === "CSRF_FAILED" ? await refreshCsrfToken() : undefined;
      if (!fresh) throw err;
      setCsrf(fresh);
      res = await send();
      if (!res.ok) throw await toApiError(res);
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    if (!text) return undefined as T;
    const type = res.headers.get("content-type") ?? "";
    return (type.includes("json") ? JSON.parse(text) : text) as T;
  } finally {
    clearTimeout(timeout);
    clearTimeout(slowTimer);
    signal?.removeEventListener("abort", onAbort);
    if (slow) {
      slowCount--;
      emit();
      onSlow?.(false);
    }
  }
}

/** Convenience wrappers. */
export const apiGet = <T>(path: string, options?: Omit<ApiOptions, "method" | "body">) =>
  api<T>(path, { ...options, method: "GET" });
export const apiPost = <T>(path: string, body?: unknown, options?: Omit<ApiOptions, "method" | "body">) =>
  api<T>(path, { ...options, method: "POST", body });
export const apiPatch = <T>(path: string, body?: unknown, options?: Omit<ApiOptions, "method" | "body">) =>
  api<T>(path, { ...options, method: "PATCH", body });
export const apiPut = <T>(path: string, body?: unknown, options?: Omit<ApiOptions, "method" | "body">) =>
  api<T>(path, { ...options, method: "PUT", body });
export const apiDelete =<T>(path: string, options?: Omit<ApiOptions, "method" | "body">) =>
  api<T>(path, { ...options, method: "DELETE" });
