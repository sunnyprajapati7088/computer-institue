/** Shared env + helpers for all specs. Keep in sync with playwright.config.ts. */
export const WEB_URL = (process.env.WEB_URL ?? "http://localhost:3000").replace(/\/$/, "");
export const API_URL = (process.env.API_URL ?? "http://localhost:4000").replace(/\/$/, "");
export const API_PREFIX = "/api/v1";

/** Absolute URL on the API origin, e.g. api("/health") → http://localhost:4000/api/v1/health */
export const api = (path: string): string => `${API_URL}${API_PREFIX}${path}`;

/** Courses list may be a bare array or a Paginated<{items}> envelope; accept both. */
export function listItems<T = unknown>(body: unknown): T[] {
  if (Array.isArray(body)) return body as T[];
  if (body && typeof body === "object" && Array.isArray((body as { items?: unknown }).items)) {
    return (body as { items: T[] }).items;
  }
  throw new Error(`Expected an array or {items: []}, got: ${JSON.stringify(body).slice(0, 200)}`);
}

/**
 * Write gate. Tests that POST data (create enquiries / stamp orders, or hit the rate limiter) only run when
 * ALLOW_WRITES=1, so the same suite can be pointed at staging/production read-only.
 * NEVER set ALLOW_WRITES=1 against a server that uses the production database.
 */
export const ALLOW_WRITES = process.env.ALLOW_WRITES === "1";
export const WRITES_SKIP_REASON = "POSTs data: set ALLOW_WRITES=1 (only against a test/dev database)";

/** The rate-limit test fills the per-IP limiter for the window; skip it with SKIP_RATE_LIMIT=1. */
export const SKIP_RATE_LIMIT = process.env.SKIP_RATE_LIMIT === "1";

/**
 * Phase 3+: an ADMIN account for approve/reject tests. Seeded by the PM into the LOCAL test database only
 * (apps/api `npm run db:seed` with ADMIN_EMAIL / ADMIN_PASSWORD, see docs/TEST_PLAN.md §14). Tests that need
 * an admin are skipped when either variable is unset. Never point these at a production account.
 */
export const QA_ADMIN_EMAIL = (process.env.QA_ADMIN_EMAIL ?? "").trim();
export const QA_ADMIN_PASSWORD = process.env.QA_ADMIN_PASSWORD ?? "";
export const HAS_ADMIN = QA_ADMIN_EMAIL !== "" && QA_ADMIN_PASSWORD !== "";
export const ADMIN_SKIP_REASON =
  "needs an admin: set QA_ADMIN_EMAIL and QA_ADMIN_PASSWORD (an ADMIN seeded into the LOCAL test DB, see TEST_PLAN §14)";
