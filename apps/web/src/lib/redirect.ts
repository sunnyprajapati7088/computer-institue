/**
 * Open-redirect guard for `?next=`. Only same-site relative paths are allowed:
 * "/dashboard/profile?tab=1" → kept; "https://evil.com", "//evil.com", "/\evil.com", "javascript:…" → fallback.
 * Auth pages are never a target (they would bounce straight back).
 */
const BASE = "http://next.invalid";
const AUTH_PAGES = ["/login", "/register", "/forgot-password"];

export function safeNextPath(raw: string | null | undefined, fallback = "/dashboard"): string {
  if (!raw || raw.length > 512) return fallback;
  // Must be a single leading slash; no backslashes or control characters (browsers treat "\" like "/").
  if (!raw.startsWith("/") || raw.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(raw)) return fallback;
  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return fallback;
  }
  if (url.origin !== BASE) return fallback;
  if (AUTH_PAGES.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** /login?next=<current path> (only safe paths are carried). */
export function loginUrl(next?: string, extra?: Record<string, string>): string {
  const qs = new URLSearchParams();
  const safe = next ? safeNextPath(next, "") : "";
  if (safe) qs.set("next", safe);
  for (const [k, v] of Object.entries(extra ?? {})) qs.set(k, v);
  const s = qs.toString();
  return s ? `/login?${s}` : "/login";
}
