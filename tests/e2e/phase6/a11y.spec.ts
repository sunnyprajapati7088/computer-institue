import AxeBuilder from "@axe-core/playwright";
import type { Page, TestInfo } from "@playwright/test";
import type { Role } from "@vc/shared";
import { blockApiWrites } from "../support/phase1";
import { main } from "../support/phase2";
import { mockPortal, waitForPortal } from "../support/phase3";
import { NOTIFICATIONS_PAGE, PAGE_READY, TID, expect, mockAdmin, test } from "../support/phase6";

/**
 * axe-core (WCAG 2.0/2.1 A + AA) on every Phase 6 admin page (mocked ADMIN, read-only), the ADMIN-only panel as STAFF,
 * and the student /dashboard/notifications page. Desktop + mobile. Fails on serious/critical violations.
 */

async function axe(page: Page, testInfo: TestInfo): Promise<void> {
  await waitForPortal(page);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  await testInfo.attach("axe-results.json", { body: JSON.stringify(results.violations, null, 2), contentType: "application/json" });
  const blocking = results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(" ")}`);
  expect(blocking, blocking.join("\n")).toEqual([]);
}

async function openMocked(page: Page, role: Role, path: string, ready: string | null): Promise<void> {
  await blockApiWrites(page);
  await mockPortal(page, { role });
  await mockAdmin(page, { role });
  const res = await page.goto(path);
  expect(res?.status()).toBe(200);
  await waitForPortal(page);
  if (ready) await expect(main(page).getByTestId(ready).first()).toBeVisible({ timeout: 15_000 });
}

test.describe("Accessibility: admin pages (mocked) @phase6 @a11y", () => {
  for (const p of PAGE_READY) {
    test(`axe: ${p.path}`, async ({ page }, testInfo) => {
      await openMocked(page, "ADMIN", p.path, p.ready);
      await axe(page, testInfo);
    });
  }

  test("axe: ADMIN-only panel shown to STAFF (/admin/settings)", async ({ page }, testInfo) => {
    await openMocked(page, "STAFF", "/admin/settings", TID.adminOnly);
    await axe(page, testInfo);
  });

  test("axe: /dashboard/notifications (unread + read items)", async ({ page }, testInfo) => {
    await openMocked(page, "STUDENT", NOTIFICATIONS_PAGE, TID.notificationItem);
    await axe(page, testInfo);
  });
});
