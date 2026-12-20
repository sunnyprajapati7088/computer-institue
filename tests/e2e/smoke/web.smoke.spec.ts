import { expect, test, type Page } from "@playwright/test";
import { SITE, whatsappLink } from "../support/contract";
import { WEB_URL } from "../support/env";

/**
 * Phase 0 web smoke — layout shell + home. Written against PROJECT_PLAN §1.1 / §3.6 and packages/shared SITE.
 * Assumptions the frontend must satisfy are listed in docs/TEST_PLAN.md ("Contract assumptions").
 */
const NAV = ["Home", "About Us", "Computer Education", "Janseva Kendra", "Gallery", "Contact Us"] as const;
const PRIMARY_PHONE = SITE.phones[0]; // 9084569937

/** The mobile menu toggle: a <button> whose accessible name contains "menu" (e.g. "Open menu"). */
const menuButton = (page: Page) => page.getByRole("button", { name: /menu/i }).first();

test.describe("Web smoke @smoke", () => {
  test("home loads with brand h1 and Hindi name", async ({ page }) => {
    const res = await page.goto("/");
    expect(res?.status()).toBe(200);
    await expect(page).toHaveTitle(/vishal computers/i);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("VISHAL COMPUTERS");
    await expect(page.getByText("विशाल कंप्यूटर्स").first()).toBeVisible();
    expect(await page.locator("html").getAttribute("lang")).toMatch(/^(en|hi)/);
  });

  test("primary phone is a tel: link and WhatsApp links to wa.me", async ({ page }) => {
    await page.goto("/");
    const tel = page.locator(`a[href^="tel:"][href*="${PRIMARY_PHONE}"]`);
    expect(await tel.count()).toBeGreaterThan(0);
    const wa = page.locator(`a[href^="${whatsappLink()}"]`); // https://wa.me/919084569937
    expect(await wa.count()).toBeGreaterThan(0);
  });

  test("header nav, Register and Login links are present (desktop)", async ({ page, isMobile }) => {
    test.skip(isMobile, "desktop layout only; mobile covered by the menu test");
    await page.goto("/");
    const header = page.getByRole("banner").filter({ has: page.getByRole("navigation") }).first();
    for (const name of NAV) {
      await expect(header.getByRole("link", { name, exact: true }).first(), name).toBeVisible();
    }
    await expect(header.getByRole("link", { name: /^register/i }).first()).toBeVisible();
    await expect(header.getByRole("link", { name: /^log\s?in/i }).first()).toBeVisible();
  });

  test("mobile menu opens (aria-expanded=true) and Escape closes it", async ({ page, isMobile }) => {
    test.skip(!isMobile, "mobile layout only");
    await page.goto("/");
    const btn = menuButton(page);
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute("aria-expanded", "false");
    await btn.click();
    await expect(btn).toHaveAttribute("aria-expanded", "true");

    const controls = await btn.getAttribute("aria-controls");
    const menu = controls ? page.locator(`[id="${controls}"]`) : page.locator("body");
    for (const name of NAV) {
      await expect(menu.getByRole("link", { name, exact: true }).first(), name).toBeVisible();
    }
    // Register / Login reachable on mobile: either inside the menu or still visible in the header.
    expect(await page.getByRole("link", { name: /^register/i }).count()).toBeGreaterThan(0);
    expect(await page.getByRole("link", { name: /^log\s?in/i }).count()).toBeGreaterThan(0);

    await page.keyboard.press("Escape");
    await expect(btn).toHaveAttribute("aria-expanded", "false");
  });

  test("skip link is the first Tab stop and targets main content", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");
    await expect(focused).toHaveText(/skip/i);
    const href = await focused.getAttribute("href");
    expect(href).toMatch(/^#.+/);
    await expect(page.locator(href!)).toHaveCount(1);
    await expect(page.getByRole("main")).toHaveCount(1);
  });

  test("unknown URL shows a 404 page", async ({ page }) => {
    const res = await page.goto("/this-page-does-not-exist-qa");
    expect(res?.status()).toBe(404);
    await expect(page.getByText(/404|not found/i).first()).toBeVisible();
    // Layout shell still present so the visitor can navigate away.
    expect(await page.getByRole("link", { name: "Home", exact: true }).count()).toBeGreaterThan(0);
  });

  test("home has no console errors or uncaught exceptions", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text()}`));
    page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    expect(errors).toEqual([]);
  });

  test("/api/v1/health via the web origin (same-origin proxy) → 200", async ({ request, isMobile }) => {
    test.skip(isMobile, "browser-independent");
    const res = await request.get(`${WEB_URL}/api/v1/health`);
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok" });
  });
});
