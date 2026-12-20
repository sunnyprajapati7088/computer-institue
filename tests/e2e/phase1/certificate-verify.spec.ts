import { expect, test, type Page } from "@playwright/test";
import { UNKNOWN_CERT_NO } from "../support/phase1";

/**
 * Phase 1: Certificate Verification page UI (/certificate-verification, GET /api/v1/certificates/verify/:certNo).
 * Read-only. VALID / REVOKED states need issued certificates and are covered in phase5/certificate-ui.spec.ts (mocked, ?id=)
 * and phase5/certificate-journeys.spec.ts (real).
 */
const input = (page: Page) => page.getByRole("main").locator(`[name="certNo"]`);
const verifyBtn = (page: Page) => page.getByRole("main").getByRole("button", { name: /verify/i }).first();
const NOT_FOUND = /not found|no certificate|could not find|does not exist/i;

test.describe("Certificate verification page @phase1", () => {
  test("bad format shows the format message and does not call the API", async ({ page }) => {
    const calls: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/certificates/verify/")) calls.push(r.url());
    });
    await page.goto("/certificate-verification");
    await input(page).fill("abc-123");
    await verifyBtn(page).click();
    await expect(page.getByText(/VCS-2026-XXXXXX|valid certificate id/i).first()).toBeVisible();
    await expect(input(page)).toHaveAttribute("aria-invalid", "true");
    expect(calls).toEqual([]);
  });

  test("unknown (valid-format) id shows the not-found state", async ({ page }) => {
    await page.goto("/certificate-verification");
    await input(page).fill(UNKNOWN_CERT_NO);
    await verifyBtn(page).click();
    await expect(page.getByText(NOT_FOUND).first()).toBeVisible({ timeout: 15_000 });
  });

  test("lower-case input is accepted (normalised to upper case)", async ({ page }) => {
    await page.goto("/certificate-verification");
    await input(page).fill(UNKNOWN_CERT_NO.toLowerCase());
    await verifyBtn(page).click();
    await expect(page.getByText(NOT_FOUND).first()).toBeVisible({ timeout: 15_000 });
  });

  test("?certNo= in the URL fills the input and verifies automatically", async ({ page }) => {
    // The lookup may run in the browser or during server rendering, so only the visible result is asserted.
    await page.goto(`/certificate-verification?certNo=${UNKNOWN_CERT_NO}`);
    await expect(input(page)).toHaveValue(UNKNOWN_CERT_NO);
    await expect(page.getByText(NOT_FOUND).first()).toBeVisible({ timeout: 15_000 });
  });
});
