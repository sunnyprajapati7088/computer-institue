import AxeBuilder from "@axe-core/playwright";
import type { Page, Route, TestInfo } from "@playwright/test";
import { OTP_RULES } from "@vc/shared";
import { ALLOW_WRITES, WRITES_SKIP_REASON } from "../support/env";
import { blockApiWrites } from "../support/phase1";
import { BUTTON, expect, fillRegisterForm, mainButton, newStudentSeed, otpInputs, test } from "../support/phase2";

/**
 * axe-core (WCAG 2.1 A/AA) on the Phase 2 pages, desktop + mobile. Fails on serious/critical.
 * Public forms run read-only (POSTs mocked). Dashboard pages need a real logged-in student → ALLOW_WRITES=1.
 */

async function axe(page: Page, testInfo: TestInfo, include?: string) {
  // Not "networkidle": on portal pages Next keeps a route prefetch stream open, so the network never goes idle.
  await page.waitForLoadState("load");
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  let builder = new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]);
  if (include) builder = builder.include(include);
  const results = await builder.analyze();
  await testInfo.attach("axe-results.json", { body: JSON.stringify(results.violations, null, 2), contentType: "application/json" });
  const blocking = results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(" ")}`);
  expect(blocking, blocking.join("\n")).toEqual([]);
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

test.describe("Accessibility: account pages @phase2 @a11y", () => {
  for (const path of ["/register", "/login", "/forgot-password"]) {
    test(`axe: ${path}`, async ({ page }, testInfo) => {
      await blockApiWrites(page);
      const res = await page.goto(path);
      expect(res?.status(), "HTTP status").toBe(200);
      await axe(page, testInfo);
    });
  }

  test("axe: /register with validation errors showing", async ({ page }, testInfo) => {
    await blockApiWrites(page);
    await page.goto("/register");
    await mainButton(page, BUTTON.register).click();
    await expect(page.getByText("Enter a valid 12-digit Aadhaar number").first()).toBeVisible();
    await axe(page, testInfo);
  });

  test("axe: /register OTP step (mocked register)", async ({ page }, testInfo) => {
    await blockApiWrites(page);
    const s = newStudentSeed("a11y");
    await page.route("**/api/v1/auth/register", (r) =>
      json(r, 201, { email: s.email, expiresInSec: OTP_RULES.expiresMinutes * 60, resendAfterSec: OTP_RULES.resendAfterSeconds }),
    );
    await page.goto("/register");
    await fillRegisterForm(page, s);
    await mainButton(page, BUTTON.register).click();
    await expect(otpInputs(page).first()).toBeVisible();
    await axe(page, testInfo);
  });

  test("axe: /forgot-password code step (mocked)", async ({ page }, testInfo) => {
    await blockApiWrites(page);
    await page.route("**/api/v1/auth/password/forgot", (r) => json(r, 200, { ok: true }));
    await page.goto("/forgot-password");
    await page.getByRole("main").locator('[name="email"]').fill("qa+a11y@example.test");
    await mainButton(page, BUTTON.sendCode).click();
    await expect(otpInputs(page).first()).toBeVisible();
    await axe(page, testInfo);
  });
});

test.describe("Accessibility: dashboard (logged in) @phase2 @a11y", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  for (const path of ["/dashboard", "/dashboard/profile", "/dashboard/password"]) {
    test(`axe: ${path}`, async ({ page, student }, testInfo) => {
      expect(student.regNo).toBeTruthy();
      const res = await page.goto(path);
      expect(res?.status(), "HTTP status").toBe(200);
      expect(new URL(page.url()).pathname).toBe(path);
      await axe(page, testInfo);
    });
  }
});
