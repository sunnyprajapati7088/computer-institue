import AxeBuilder from "@axe-core/playwright";
import type { Page, TestInfo } from "@playwright/test";
import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, WRITES_SKIP_REASON } from "../support/env";
import { blockApiWrites } from "../support/phase1";
import { main } from "../support/phase2";
import { COURSE_SLUGS, applyOk, approveOk, mockPortal, waitForPortal } from "../support/phase3";
import { examCourse, examFor } from "../support/phase4";
import {
  CERTIFICATES_PATH,
  CERT_SKIP_REASON,
  MOCK_CERT_ID,
  QA_DB_ENABLED,
  VERIFY_TEXT,
  certView,
  certificateFor,
  certificatePath,
  expect,
  mockCertificate,
  mockCertificates,
  passExam,
  releaseCertificate,
  test,
  verifyPagePath,
  type CertMockOptions,
} from "../support/phase5";

/**
 * axe-core (WCAG 2.0/2.1 A + AA) on the Phase 5 pages, desktop + mobile. Fails on serious/critical violations.
 * 1. Mocked (read-only): /dashboard/certificates (empty + three states), the certificate page (AVAILABLE, PENDING
 *    message), the verify page (VALID, REVOKED, NOT_FOUND via ?id=).
 * 2. Real stack (ALLOW_WRITES=1 + QA_ADMIN_* + QA_DB_URL): list, certificate page, verify page VALID.
 */

async function axe(page: Page, testInfo: TestInfo) {
  await waitForPortal(page);
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  await testInfo.attach("axe-results.json", { body: JSON.stringify(results.violations, null, 2), contentType: "application/json" });
  const blocking = results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes.length} nodes) e.g. ${v.nodes[0]?.target.join(" ")}`);
  expect(blocking, blocking.join("\n")).toEqual([]);
}

async function setup(page: Page, opts: CertMockOptions = {}) {
  await blockApiWrites(page);
  await mockPortal(page);
  return mockCertificates(page, opts);
}

const three = () => [
  mockCertificate("AVAILABLE"),
  mockCertificate("PENDING", { id: "0190a0a0-5555-7000-8000-000000000002", courseSlug: COURSE_SLUGS[1] }),
  mockCertificate("REVOKED", { id: "0190a0a0-5555-7000-8000-000000000003" }),
];

test.describe("Accessibility: certificate pages (mocked) @phase5 @a11y", () => {
  test("axe: /dashboard/certificates empty and with PENDING / AVAILABLE / REVOKED", async ({ page }, testInfo) => {
    const mock = await setup(page, { certificates: [] });
    await page.goto(CERTIFICATES_PATH);
    await axe(page, testInfo);
    mock.certificates.push(...three());
    await page.reload();
    await expect(main(page).getByTestId("certificate-card").first()).toBeVisible();
    await axe(page, testInfo);
  });

  test("axe: certificate page (AVAILABLE) and the PENDING message", async ({ page }, testInfo) => {
    const mock = await setup(page, { certificates: [mockCertificate("AVAILABLE")] });
    await page.goto(certificatePath(MOCK_CERT_ID));
    await expect(certView(page)).toBeVisible({ timeout: 15_000 });
    await axe(page, testInfo);
    mock.certificates.splice(0, 1, mockCertificate("PENDING"));
    await page.reload();
    await axe(page, testInfo);
  });

  for (const status of ["AVAILABLE", "REVOKED", "PENDING"] as const) {
    test(`axe: verify page ${status === "AVAILABLE" ? "VALID" : status === "PENDING" ? "NOT_FOUND" : "REVOKED"} via ?id=`, async ({ page }, testInfo) => {
      const c = mockCertificate(status);
      await setup(page, { certificates: [c] });
      await page.goto(verifyPagePath(c.certNo));
      const text = status === "AVAILABLE" ? VERIFY_TEXT.VALID : status === "REVOKED" ? VERIFY_TEXT.REVOKED : VERIFY_TEXT.NOT_FOUND;
      await expect(main(page).getByText(text).first()).toBeVisible({ timeout: 15_000 });
      await axe(page, testInfo);
    });
  }
});

test.describe("Accessibility: certificate pages (real student) @phase5 @a11y", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);
  test.skip(!QA_DB_ENABLED, CERT_SKIP_REASON);

  test("axe: list, certificate page, verify page VALID", async ({ page, student, studentClient, admin }, testInfo) => {
    test.setTimeout(120_000);
    expect(student.regNo).toBeTruthy();
    const slug = examCourse();
    const admission = await approveOk(admin, (await applyOk(studentClient, { courseSlug: slug })).id);
    await passExam(studentClient, (await examFor(studentClient, admission.id, slug)).examId);
    const c = await certificateFor(studentClient, slug);
    await page.goto(CERTIFICATES_PATH);
    await axe(page, testInfo);
    await releaseCertificate(c.id);
    await page.goto(certificatePath(c.id));
    await expect(certView(page)).toBeVisible({ timeout: 15_000 });
    await axe(page, testInfo);
    await page.goto(verifyPagePath(c.certNo));
    await expect(main(page).getByTestId("verify-result")).toHaveAttribute("data-status", "VALID", { timeout: 15_000 });
    await expect(main(page).getByTestId("verify-result")).toContainText(VERIFY_TEXT.VALID);
    await axe(page, testInfo);
  });
});
