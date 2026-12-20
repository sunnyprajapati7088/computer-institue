import { expect, test } from "@playwright/test";
import type { ApiError } from "@vc/shared";
import { ALLOW_WRITES, SKIP_RATE_LIMIT, WRITES_SKIP_REASON, api } from "../support/env";
import { csrfHeaders } from "../support/phase1";

/**
 * Rate limit on POST /enquiries → 429 RATE_LIMITED + Retry-After.
 * Sends INVALID bodies (422) so no rows are created, but it fills the per-IP limiter for the whole window,
 * which makes later write tests from the same IP fail with 429. That's why it:
 *   - runs in its own Playwright project "rate-limit" that depends on desktop-chrome + mobile-chrome (so it runs last),
 *   - needs ALLOW_WRITES=1, and is skipped with SKIP_RATE_LIMIT=1.
 * Run it alone: npx playwright test --project=rate-limit --no-deps
 */
test.describe("Rate limit @phase1 @api @writes @ratelimit", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(SKIP_RATE_LIMIT, "SKIP_RATE_LIMIT=1");

  test("rapid POST /enquiries eventually → 429 RATE_LIMITED with Retry-After", async ({ request }) => {
    const headers = await csrfHeaders(request);
    const statuses: number[] = [];
    let limited: Awaited<ReturnType<typeof request.post>> | undefined;
    for (let i = 0; i < 60 && !limited; i++) {
      const res = await request.post(api("/enquiries"), { data: { name: "", phone: "1", email: "x", subject: "x", message: "" }, headers });
      statuses.push(res.status());
      if (res.status() === 429) limited = res;
      else expect([422, 403], `unexpected status ${res.status()}`).toContain(res.status());
    }
    expect(limited, `no 429 after ${statuses.length} requests: ${statuses.join(",")}`).toBeDefined();
    const body = (await limited!.json()) as ApiError;
    expect(body.error.code).toBe("RATE_LIMITED");
    expect(Number(limited!.headers()["retry-after"])).toBeGreaterThan(0);

    // Bypass attempt (S8): a spoofed X-Forwarded-For must not reset the counter.
    const spoofed = await request.post(api("/enquiries"), {
      data: { name: "" },
      headers: { ...headers, "x-forwarded-for": "203.0.113.77" },
    });
    // Soft: locally (no proxy in front, `trust proxy` on) this can be a false alarm; it is decisive behind Render's proxy.
    expect.soft(spoofed.status(), "X-Forwarded-For reset the limiter").toBe(429);
  });
});
