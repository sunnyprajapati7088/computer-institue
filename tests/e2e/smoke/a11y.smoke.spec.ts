import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** axe-core scan: fail on any serious/critical WCAG 2.1 A/AA violation. Extend the page list each phase. */
const PAGES = ["/"];

test.describe("Accessibility smoke @smoke @a11y", () => {
  for (const path of PAGES) {
    test(`axe: no serious/critical violations on ${path}`, async ({ page }, testInfo) => {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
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
});
