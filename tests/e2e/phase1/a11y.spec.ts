import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { PHASE1_PAGES, UNKNOWN_CERT_NO } from "../support/phase1";

/**
 * axe-core (WCAG 2.1 A/AA) on every Phase 1 page, on desktop and mobile.
 * Fails on serious/critical; moderate/minor are attached to the report as bugs-to-log, not blockers.
 */
const EXTRA = ["/this-page-does-not-exist-qa", `/certificate-verification?certNo=${UNKNOWN_CERT_NO}`];

test.describe("Accessibility @phase1 @a11y", () => {
  for (const path of [...PHASE1_PAGES, ...EXTRA]) {
    test(`axe: no serious/critical violations on ${path}`, async ({ page }, testInfo) => {
      const res = await page.goto(path);
      // Don't let an axe pass on the 404 page count as a pass for a page that isn't built.
      if (!EXTRA.includes(path) || path.includes("certNo")) expect(res?.status(), "HTTP status").toBe(200);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      await testInfo.attach("axe-results.json", {
        body: JSON.stringify(results.violations, null, 2),
        contentType: "application/json",
      });
      const blocking = results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(" ")}`);
      expect(blocking, blocking.join("\n")).toEqual([]);
    });
  }

  test("axe: contact form with validation errors showing", async ({ page }) => {
    await page.route("**/api/v1/**", (r) => (r.request().method() === "GET" ? r.continue() : r.abort()));
    await page.goto("/contact");
    await page.getByRole("main").locator("form").first().getByRole("button", { name: /send|submit/i }).first().click();
    await expect(page.getByText("Enter a valid 10-digit mobile number").first()).toBeVisible();
    const results = await new AxeBuilder({ page }).include("main form").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const blocking = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.help}`);
    expect(blocking, blocking.join("\n")).toEqual([]);
  });
});
