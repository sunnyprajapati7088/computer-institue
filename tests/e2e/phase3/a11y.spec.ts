import AxeBuilder from "@axe-core/playwright";
import type { Page, TestInfo } from "@playwright/test";
import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, WRITES_SKIP_REASON } from "../support/env";
import { blockApiWrites } from "../support/phase1";
import {
  COURSE_SLUGS,
  admissionField,
  applyOk,
  expect,
  fakeDetail,
  mockPortal,
  pickCourse,
  printPath,
  submitButton,
  test,
  waitForPortal,
  waitHydrated,
} from "../support/phase3";

/**
 * axe-core (WCAG 2.0/2.1 A + AA) on the Phase 3 pages, desktop + mobile. Fails on serious/critical violations.
 * 1. Mocked (read-only, runs anywhere): mockPortal() fakes the logged-in student/admin, POSTs blocked.
 * 2. Real stack (ALLOW_WRITES=1; the admin page also needs QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD).
 */

async function axe(page: Page, testInfo: TestInfo) {
  // Not "networkidle": on portal pages Next keeps a route prefetch stream open, so the network never goes idle.
  await waitForPortal(page);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  await testInfo.attach("axe-results.json", { body: JSON.stringify(results.violations, null, 2), contentType: "application/json" });
  const blocking = results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(" ")}`);
  expect(blocking, blocking.join("\n")).toEqual([]);
}

test.describe("Accessibility: admission pages (mocked) @phase3 @a11y", () => {
  const d = fakeDetail({}, { courseSlug: COURSE_SLUGS[0] });

  for (const path of ["/dashboard/admission", "/dashboard/admission/new", printPath(d.id)]) {
    test(`axe: ${path}`, async ({ page }, testInfo) => {
      await blockApiWrites(page);
      await mockPortal(page, { admissions: [d] });
      const res = await page.goto(path);
      expect(res?.status(), "HTTP status").toBe(200);
      expect(new URL(page.url()).pathname).toBe(path);
      await axe(page, testInfo);
    });
  }

  test("axe: /dashboard/admission/new with validation errors showing", async ({ page }, testInfo) => {
    await blockApiWrites(page);
    await mockPortal(page);
    await page.goto("/dashboard/admission/new");
    await waitHydrated(admissionField(page, "qualification"));
    await submitButton(page).click();
    await expect(page.getByText("Highest qualification & details is required").first()).toBeVisible();
    await axe(page, testInfo);
  });

  test("axe: /admin/admissions (mocked admin)", async ({ page }, testInfo) => {
    await blockApiWrites(page);
    await mockPortal(page, { role: "ADMIN", admissions: [d] });
    const res = await page.goto("/admin/admissions");
    expect(res?.status(), "HTTP status").toBe(200);
    await expect(page.getByRole("main")).toContainText(d.admissionNo);
    await axe(page, testInfo);
  });
});

test.describe("Accessibility: admission pages (real student) @phase3 @a11y", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("axe: /dashboard/admission/new, /dashboard/admission and the print page", async ({ page, studentClient, student }, testInfo) => {
    expect(student.regNo).toBeTruthy();
    await page.goto(`/dashboard/admission/new?course=${pickCourse()}`);
    await waitHydrated(admissionField(page, "qualification"));
    await axe(page, testInfo);
    const a = await applyOk(studentClient, { courseSlug: pickCourse() });
    for (const path of ["/dashboard/admission", printPath(a.id)]) {
      await page.goto(path);
      await expect(page.getByRole("main")).toContainText(a.admissionNo);
      await axe(page, testInfo);
    }
  });
});

test.describe("Accessibility: admin admissions (real admin) @phase3 @a11y", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  test("axe: /admin/admissions", async ({ adminPage }, testInfo) => {
    const res = await adminPage.goto("/admin/admissions");
    expect(res?.status(), "HTTP status").toBe(200);
    await axe(adminPage, testInfo);
  });
});
