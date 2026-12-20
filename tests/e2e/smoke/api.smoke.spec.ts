import { expect, test } from "@playwright/test";
import { api, listItems } from "../support/env";
import { COURSES } from "../support/contract";

/**
 * Phase 0 API smoke — written against the agreed contract (PROJECT_PLAN §3.3 + packages/shared), not current code.
 * Hits the API origin directly (API_URL). API checks are browser-independent, so they run only in desktop-chrome.
 */
test.describe("API smoke @smoke", () => {
  test.skip(({ isMobile }) => isMobile, "API checks run once, in the desktop project");

  test("GET /health → 200 {status:'ok'}", async ({ request }) => {
    const res = await request.get(api("/health"));
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("application/json");
    expect(await res.json()).toMatchObject({ status: "ok" });
  });

  test("GET /courses → 13 courses with slug, name, fee", async ({ request }) => {
    const res = await request.get(api("/courses"));
    expect(res.status()).toBe(200);
    const items = listItems<Record<string, unknown>>(await res.json());
    expect(items).toHaveLength(COURSES.length);
    expect(COURSES.length).toBe(13);
    for (const c of items) {
      expect(typeof c.slug, JSON.stringify(c)).toBe("string");
      expect(typeof c.name, JSON.stringify(c)).toBe("string");
      expect(typeof c.fee, JSON.stringify(c)).toBe("number");
    }
    expect(new Set(items.map((c) => c.slug))).toEqual(new Set(COURSES.map((c) => c.slug)));
  });

  test("GET /courses/c-c → C, C++ with fee 5000", async ({ request }) => {
    const res = await request.get(api("/courses/c-c"));
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ slug: "c-c", name: "C, C++", fee: 5000 });
  });

  test("GET /courses/does-not-exist → 404 NOT_FOUND envelope", async ({ request }) => {
    const res = await request.get(api("/courses/does-not-exist"));
    expect(res.status()).toBe(404);
    const body = await res.json();
    expect(body).toMatchObject({ error: { code: "NOT_FOUND" } });
    expect(typeof body.error.message).toBe("string");
  });

  test("GET /auth/me without a session → 401 UNAUTHENTICATED", async ({ request }) => {
    const res = await request.get(api("/auth/me"));
    expect(res.status()).toBe(401);
    expect(await res.json()).toMatchObject({ error: { code: "UNAUTHENTICATED" } });
  });

  test("POST /internal/cron without x-cron-secret → 401/403", async ({ request }) => {
    const res = await request.post(api("/internal/cron"));
    expect([401, 403]).toContain(res.status());
  });

  test("POST /internal/cron with a wrong x-cron-secret → 401/403", async ({ request }) => {
    const res = await request.post(api("/internal/cron"), { headers: { "x-cron-secret": "definitely-wrong" } });
    expect([401, 403]).toContain(res.status());
  });

  test("unknown API route → 404 with error envelope (no stack trace leak)", async ({ request }) => {
    const res = await request.get(api("/no-such-route-xyz"));
    expect(res.status()).toBe(404);
    const text = await res.text();
    expect(text).not.toMatch(/at\s+\S+\s+\(.*:\d+:\d+\)/); // no stack frames
    expect(JSON.parse(text)).toMatchObject({ error: { code: "NOT_FOUND" } });
  });
});
