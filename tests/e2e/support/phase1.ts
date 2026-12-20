import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { COURSES, CSRF_HEADER, type CsrfDto } from "@vc/shared";
import { api } from "./env";

/** Phase 1 public pages (PROJECT_PLAN §1.1). Keep in sync with scripts/check-links.mjs SEED_PAGES. */
export const STATIC_PAGES = [
  "/",
  "/about",
  "/computer-education",
  "/janseva-kendra",
  "/stamps",
  "/gallery",
  "/contact",
  "/privacy",
  "/terms",
  "/certificate-verification",
] as const;
export const COURSE_PAGES = COURSES.map((c) => `/courses/${c.slug}`);
export const PHASE1_PAGES: string[] = [...STATIC_PAGES, ...COURSE_PAGES];

/** Header navigation (apps/web MAIN_NAV) → expected path. Names are matched as regexes on the accessible name. */
export const NAV_LINKS: { name: RegExp; path: string }[] = [
  { name: /^home/i, path: "/" },
  { name: /^about/i, path: "/about" },
  { name: /^computer education/i, path: "/computer-education" },
  { name: /^janseva kendra/i, path: "/janseva-kendra" },
  { name: /^stamps?/i, path: "/stamps" },
  { name: /^gallery/i, path: "/gallery" },
  { name: /^contact/i, path: "/contact" },
];

/** A certificate id with the right format that will never be issued (year 2000). */
export const UNKNOWN_CERT_NO = "VCS-2000-ZZZZZZ";
export const ORDER_NO_RE = /^VCS\/STM\/\d{4}\/\d{4,}$/;

/** Collects console errors and uncaught exceptions for the lifetime of the page. */
export function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console.error: ${m.text()}`);
  });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

/**
 * Read-only guard: abort every non-GET request to /api/v1 unless a later page.route() mocks it.
 * (Routes registered later win, so call this FIRST, then add mocks.)
 * Returns the list of blocked requests so a test can assert "nothing was sent".
 */
export async function blockApiWrites(page: Page): Promise<string[]> {
  const blocked: string[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    if (["GET", "HEAD", "OPTIONS"].includes(req.method())) return route.continue();
    blocked.push(`${req.method()} ${req.url()}`);
    return route.abort("blockedbyclient");
  });
  return blocked;
}

/** Records every non-GET /api/v1 request the page makes (mocked, blocked or real). */
export function recordApiWrites(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/api/v1/") && !["GET", "HEAD", "OPTIONS"].includes(req.method())) {
      seen.push(`${req.method()} ${new URL(req.url()).pathname}`);
    }
  });
  return seen;
}

/** GET /auth/csrf: the request context keeps the vc_csrf cookie; returns headers to send on writes. */
export async function csrfHeaders(request: APIRequestContext): Promise<Record<string, string>> {
  const res = await request.get(api("/auth/csrf"));
  if (res.status() !== 200) throw new Error(`GET /auth/csrf → ${res.status()}`);
  const body = (await res.json()) as CsrfDto;
  return { [CSRF_HEADER]: body.csrfToken };
}

/** Horizontal overflow in px at the current viewport (0 = no horizontal scroll). */
export async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth);
}

/** Fill a text input/textarea, or pick an option in a <select> (by label, else the first real option). */
export async function setControl(control: Locator, value?: string): Promise<void> {
  const tag = await control.evaluate((el) => el.tagName.toLowerCase());
  if (tag === "select") {
    if (value) {
      // Match the option value, the exact label, or a label that starts with the value
      // (e.g. "Self-Inking Stamp — 38 x 14 mm — ₹300"). Resolving first avoids selectOption's
      // auto-wait timing out on a label that never matches exactly.
      const match = await control.locator("option").evaluateAll((os, v) => {
        const opts = os as HTMLOptionElement[];
        const label = (o: HTMLOptionElement) => (o.textContent ?? "").trim();
        return (
          opts.find((o) => o.value === v) ??
          opts.find((o) => label(o) === v) ??
          opts.find((o) => label(o).toLowerCase().startsWith(v.toLowerCase()))
        )?.value;
      }, value);
      if (match === undefined) throw new Error(`No <option> matching "${value}"`);
      await control.selectOption(match);
    } else {
      const options = await control.locator("option").evaluateAll((os) =>
        (os as HTMLOptionElement[]).filter((o) => o.value && !o.disabled).map((o) => o.value),
      );
      await control.selectOption(options[0]);
    }
    return;
  }
  await control.fill(value ?? "");
}

/* ---------- generated upload payloads (never commit binary fixtures) ---------- */

/** A valid 1×1 PNG (68 bytes). */
export const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
/** PNG magic bytes + padding to just over 2 MB (UPLOAD_LIMITS.maxBytes). */
export const oversizePng = (bytes = 2 * 1024 * 1024 + 1024): Buffer => {
  const buf = Buffer.alloc(bytes);
  TINY_PNG.copy(buf, 0, 0, 33); // signature + IHDR
  return buf;
};
/** Bytes that are not an image (Windows PE header / HTML), to be sent with an image name and MIME type. */
export const FAKE_EXE = Buffer.from("MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00 This program cannot be run in DOS mode.", "latin1");
export const FAKE_HTML = Buffer.from("<!DOCTYPE html><html><body><script>alert(1)</script></body></html>");

/** Tag automated rows so staff can find and delete them. */
export const QA_TAG = "[QA automated test]";
