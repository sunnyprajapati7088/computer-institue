import type { Page } from "@playwright/test";
import { COURSES, type AdmissionDetailDto, type CertificateDetailDto } from "@vc/shared";
import { blockApiWrites, recordApiWrites } from "../support/phase1";
import { main } from "../support/phase2";
import { fakeDetail, mockPortal, siteChrome, waitForPortal, waitHydrated } from "../support/phase3";
import {
  A4_LANDSCAPE,
  CERTIFICATES_PATH,
  CERT_NOT_FOUND_TEXT,
  EMAIL_SENT_TEXT,
  MOCK_CERT_ID,
  MOCK_CERT_NO,
  MOCK_REVOKE_REASON,
  PENDING_TEXT,
  PRINT_INSTEAD_TEXT,
  REASON_REQUIRED_TEXT,
  REVOKED_TEXT,
  TID,
  TOO_MANY_TEXT,
  VERIFY_TEXT,
  cancelInDialog,
  certCard,
  certCards,
  certDialog,
  certPanel,
  certQr,
  certView,
  certificatePath,
  confirmRestore,
  confirmRevoke,
  dateText,
  downloadButton,
  emailButton,
  expect,
  hasLandscapePageRule,
  isEmailPost,
  mockCertificate,
  mockCertificates,
  printCertButton,
  printedCount,
  reasonInput,
  restoreButton,
  revokeButton,
  stubPrint,
  test,
  toCertificateDto,
  verifyInput,
  verifyPagePath,
  viewLink,
  type CertMock,
  type CertMockOptions,
} from "../support/phase5";

/**
 * Phase 5 certificate UI, READ-ONLY: every write to /api/v1 is blocked or mocked (blockApiWrites first, then
 * mockPortal, then mockCertificates: later routes win); the logged-in student/admin is faked. Safe against any
 * server. Desktop + mobile. UI assumptions and every locator: header of support/phase5.ts.
 */

async function setup(page: Page, opts: CertMockOptions = {}, role: "STUDENT" | "ADMIN" = "STUDENT", admissions: AdmissionDetailDto[] = []): Promise<CertMock> {
  await blockApiWrites(page);
  await mockPortal(page, { role, admissions });
  return mockCertificates(page, { admissions, ...opts });
}

async function openCertificate(page: Page, id = MOCK_CERT_ID): Promise<void> {
  const res = await page.goto(certificatePath(id));
  expect(res?.status(), "HTTP status").toBe(200);
  await waitForPortal(page);
}

/* ============================================================== list */

test.describe("My Certificates list (mocked) @phase5", () => {
  test("no certificates → empty state", async ({ page }) => {
    await setup(page, { certificates: [] });
    await page.goto(CERTIFICATES_PATH);
    await waitForPortal(page);
    await expect(main(page).getByTestId(TID.empty)).toBeVisible();
    await expect(certCards(page)).toHaveCount(0);
  });

  test("PENDING card shows the course and the date it becomes available; no view link", async ({ page }) => {
    const c = mockCertificate("PENDING");
    await setup(page, { certificates: [c] });
    await page.goto(CERTIFICATES_PATH);
    await waitForPortal(page);
    const card = certCard(page, c.courseName);
    await expect(card).toHaveAttribute("data-status", "PENDING");
    await expect(card).toContainText(dateText(c.availableAt));
    await expect(viewLink(card, c.id)).toHaveCount(0);
    await expect(card).not.toContainText(c.certNo); // the number is not public until released
  });

  test("AVAILABLE card links to /dashboard/certificates/<id>; REVOKED card shows the reason", async ({ page }) => {
    const ok = mockCertificate("AVAILABLE");
    // A second course, so the two cards name different courses.
    const second = COURSES.find((x) => x.name !== ok.courseName)!;
    const other = mockCertificate("REVOKED", { id: "0190a0a0-5555-7000-8000-000000000002", certNo: MOCK_CERT_NO.replace(/.$/, "8"), courseSlug: second.slug });
    await setup(page, { certificates: [ok, other] });
    await page.goto(CERTIFICATES_PATH);
    await waitForPortal(page);
    await expect(certCards(page)).toHaveCount(2);
    await expect(certCards(page, "AVAILABLE")).toHaveCount(1);
    await expect(certCards(page, "REVOKED")).toHaveCount(1);
    const revoked = certCard(page, second.name);
    await expect(revoked).toContainText(REVOKED_TEXT);
    await expect(revoked).toContainText(MOCK_REVOKE_REASON);
    const link = viewLink(certCard(page, ok.courseName), ok.id);
    await waitHydrated(link);
    await link.click();
    await page.waitForURL((u) => u.pathname === certificatePath(ok.id), { timeout: 15_000 });
    await expect(certView(page)).toBeVisible({ timeout: 15_000 });
  });
});

/* ============================================================== certificate page */

test.describe("Certificate page (mocked) @phase5", () => {
  test("AVAILABLE: the certificate shows name, father, Reg No, course, grade, marks, Cert ID and a QR with the verify URL", async ({ page }) => {
    const c = mockCertificate("AVAILABLE");
    await setup(page, { certificates: [c] });
    await openCertificate(page);
    const v = certView(page);
    await expect(v).toBeVisible();
    for (const t of [c.student.fullName, c.student.fatherName, c.student.regNo, c.course.name, c.certNo, c.marks]) await expect(v).toContainText(t);
    await expect(v).toContainText(new RegExp(`(^|[^A-Za-z])${c.grade.replace("+", "\\+")}(?![A-Za-z+])`));
    await expect(certQr(page)).toBeVisible();
    await expect(certQr(page)).toHaveAttribute("data-verify-url", c.verifyUrl);
    await expect(downloadButton(page)).toBeVisible();
    await expect(emailButton(page)).toBeVisible();
    await expect(printCertButton(page)).toBeVisible();
  });

  test("PENDING (403) → 'available on …' message, no certificate, no actions", async ({ page }) => {
    const c = mockCertificate("PENDING");
    await setup(page, { certificates: [c] });
    await openCertificate(page);
    await expect(main(page).getByText(PENDING_TEXT).first()).toBeVisible();
    await expect(certView(page)).toHaveCount(0);
    await expect(page.getByTestId(TID.download)).toHaveCount(0);
    await expect(page.getByTestId(TID.email)).toHaveCount(0);
  });

  test("REVOKED (403) → revoked message with the reason, no certificate", async ({ page }) => {
    await setup(page, { certificates: [mockCertificate("REVOKED")] });
    await openCertificate(page);
    await expect(main(page).getByText(REVOKED_TEXT).first()).toBeVisible();
    await expect(main(page)).toContainText(MOCK_REVOKE_REASON);
    await expect(certView(page)).toHaveCount(0);
    await expect(page.getByTestId(TID.download)).toHaveCount(0);
  });

  test("unknown id (404) → not-found message", async ({ page }) => {
    await setup(page, { certificates: [mockCertificate("AVAILABLE")] });
    await openCertificate(page, "0190a0a0-5555-7000-8000-00000000dead");
    await expect(main(page).getByText(CERT_NOT_FOUND_TEXT).first()).toBeVisible();
    await expect(certView(page)).toHaveCount(0);
  });

  test("Download PDF saves <certNo>.pdf", async ({ page }) => {
    const c = mockCertificate("AVAILABLE");
    const mock = await setup(page, { certificates: [c] });
    await openCertificate(page);
    await waitHydrated(downloadButton(page));
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 15_000 }), downloadButton(page).click()]);
    expect(download.suggestedFilename()).toBe(`${c.certNo}.pdf`);
    expect(mock.pdfs).toEqual([c.id]);
  });

  test("Download PDF 409 (name the PDF font cannot draw) → message to use Print / Save as PDF", async ({ page }) => {
    await setup(page, { certificates: [mockCertificate("AVAILABLE")], pdfStatus: 409 });
    await openCertificate(page);
    await waitHydrated(downloadButton(page));
    await downloadButton(page).click();
    await expect(page.getByText(PRINT_INSTEAD_TEXT).filter({ visible: true }).first()).toBeVisible();
    await expect(certView(page)).toBeVisible();
  });

  test("Email me → success message; a double click sends ONE request", async ({ page }) => {
    const c = mockCertificate("AVAILABLE");
    const mock = await setup(page, { certificates: [c], emailDelayMs: 800 });
    await openCertificate(page);
    const btn = emailButton(page);
    await waitHydrated(btn);
    await btn.dblclick();
    await expect(page.getByText(EMAIL_SENT_TEXT).filter({ visible: true }).first()).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(500);
    expect(mock.emails).toEqual([c.id]);
  });

  test("Email me 429 → 'too many, try later' message", async ({ page }) => {
    const mock = await setup(page, { certificates: [mockCertificate("AVAILABLE")], emailStatus: 429 });
    await openCertificate(page);
    await waitHydrated(emailButton(page));
    const sent = page.waitForResponse((r) => isEmailPost(r.request().method(), r.url()));
    await emailButton(page).click();
    expect((await sent).status()).toBe(429);
    await expect(page.getByText(TOO_MANY_TEXT).filter({ visible: true }).first()).toBeVisible();
    expect(mock.emails).toHaveLength(1);
  });

  test("Print: calls window.print; print media hides site chrome and buttons; landscape A4 width", async ({ page }) => {
    const c = mockCertificate("AVAILABLE");
    await stubPrint(page);
    await setup(page, { certificates: [c] });
    await openCertificate(page);
    await waitHydrated(printCertButton(page));
    await printCertButton(page).click();
    await expect.poll(() => printedCount(page)).toBe(1);

    expect(await hasLandscapePageRule(page), "a CSS @page { size: … landscape } rule").toBe(true);
    await page.setViewportSize(A4_LANDSCAPE);
    await page.emulateMedia({ media: "print" });
    await expect(siteChrome(page).filter({ visible: true }), "site header/footer hidden in print").toHaveCount(0);
    for (const id of [TID.download, TID.email, TID.print]) {
      await expect(page.getByTestId(id).filter({ visible: true }), `${id} hidden in print`).toHaveCount(0);
    }
    await expect(certView(page)).toBeVisible();
    await expect(certView(page)).toContainText(c.certNo);
    await expect(certQr(page)).toBeVisible();
    const overflow = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth);
    expect(overflow, "no horizontal overflow at A4 landscape width").toBeLessThanOrEqual(1);
    const box = (await certView(page).boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(A4_LANDSCAPE.width + 1);
    expect(box.width, "landscape: wider than tall").toBeGreaterThan(box.height);
    await page.emulateMedia({ media: "screen" });
  });

  test("logged out /dashboard/certificates and a certificate page → /login?next=…", async ({ page }) => {
    for (const path of [CERTIFICATES_PATH, certificatePath(MOCK_CERT_ID)]) {
      await page.goto(path);
      await page.waitForURL((u) => u.pathname === "/login", { timeout: 15_000 });
      expect(new URL(page.url()).searchParams.get("next")).toBe(path);
    }
  });
});

/* ============================================================== admin panel */

function adminSetup(c: CertificateDetailDto): AdmissionDetailDto[] {
  const d = fakeDetail({ status: "COMPLETED" });
  d.certificate = toCertificateDto(c);
  return [d];
}

test.describe("Admin certificate panel (mocked admin) @phase5", () => {
  test("Revoke: dialog, Cancel sends nothing, reason required, Confirm POSTs {reason}; panel shows REVOKED", async ({ page }) => {
    const c = mockCertificate("AVAILABLE");
    const admissions = adminSetup(c);
    const mock = await setup(page, { certificates: [c] }, "ADMIN", admissions);
    const writes = recordApiWrites(page);
    await page.goto(`/admin/admissions/${encodeURIComponent(admissions[0].id)}`);
    await waitForPortal(page);
    const panel = certPanel(page);
    await expect(panel).toContainText(c.certNo);
    await expect(panel).toContainText(/AVAILABLE/i);
    await expect(page.getByTestId(TID.restore).filter({ visible: true })).toHaveCount(0);

    await waitHydrated(revokeButton(page));
    await revokeButton(page).click();
    await expect(certDialog(page)).toBeVisible();
    await cancelInDialog(page).click();
    await expect(certDialog(page)).toHaveCount(0);
    expect(mock.revokes).toEqual([]);

    await revokeButton(page).click();
    await confirmRevoke(page).click(); // empty reason
    await expect(certDialog(page).getByText(REASON_REQUIRED_TEXT).first()).toBeVisible();
    expect(mock.revokes, "no POST without a reason").toEqual([]);

    await reasonInput(page).fill(MOCK_REVOKE_REASON);
    await confirmRevoke(page).click();
    await expect.poll(() => mock.revokes.length).toBe(1);
    expect(mock.revokes[0]).toEqual({ id: c.id, body: { reason: MOCK_REVOKE_REASON } });
    await expect(panel).toContainText(/REVOKED/i, { timeout: 10_000 });
    await expect(panel).toContainText(MOCK_REVOKE_REASON);
    expect(writes.filter((w) => w.includes("/revoke"))).toHaveLength(1);
  });

  test("Restore: dialog, Cancel sends nothing, Confirm POSTs once; panel shows AVAILABLE", async ({ page }) => {
    const c = mockCertificate("REVOKED");
    const admissions = adminSetup(c);
    const mock = await setup(page, { certificates: [c] }, "ADMIN", admissions);
    await page.goto(`/admin/admissions/${encodeURIComponent(admissions[0].id)}`);
    await waitForPortal(page);
    const panel = certPanel(page);
    await expect(panel).toContainText(/REVOKED/i);
    await expect(page.getByTestId(TID.revoke).filter({ visible: true })).toHaveCount(0);

    await waitHydrated(restoreButton(page));
    await restoreButton(page).click();
    await expect(certDialog(page)).toBeVisible();
    await cancelInDialog(page).click();
    expect(mock.restores).toEqual([]);

    await restoreButton(page).click();
    await confirmRestore(page).dblclick();
    // The panel's status attribute, not its text: "Available from" is a label that is always there.
    await expect(panel).toHaveAttribute("data-status", "AVAILABLE", { timeout: 10_000 });
    expect(mock.restores).toEqual([c.id]);
  });
});

/* ============================================================== public verify page via ?id= */

test.describe("Verify page states via ?id= (mocked) @phase5", () => {
  test("VALID shows name, course, grade", async ({ page }) => {
    const c = mockCertificate("AVAILABLE");
    const mock = await setup(page, { certificates: [c] });
    await page.goto(verifyPagePath(c.certNo));
    await expect(verifyInput(page)).toHaveValue(c.certNo);
    await expect(main(page).getByTestId("verify-result")).toHaveAttribute("data-status", "VALID", { timeout: 15_000 });
    await expect(main(page).getByTestId("verify-result")).toContainText(VERIFY_TEXT.VALID);
    for (const t of [c.student.fullName, c.courseName]) await expect(main(page)).toContainText(t);
    expect(mock.verifies).toContain(c.certNo);
  });

  test("REVOKED shows the revoked state and no name", async ({ page }) => {
    const c = mockCertificate("REVOKED");
    await setup(page, { certificates: [c] });
    await page.goto(verifyPagePath(c.certNo));
    await expect(main(page).getByTestId("verify-result")).toHaveAttribute("data-status", "REVOKED", { timeout: 15_000 });
    await expect(main(page).getByTestId("verify-result")).toContainText(VERIFY_TEXT.REVOKED);
    await expect(main(page)).not.toContainText(c.student.fullName);
  });

  test("PENDING / unknown → not found", async ({ page }) => {
    const c = mockCertificate("PENDING");
    await setup(page, { certificates: [c] });
    await page.goto(verifyPagePath(c.certNo));
    await expect(main(page).getByTestId("verify-result")).toHaveAttribute("data-status", "NOT_FOUND", { timeout: 15_000 });
    await expect(main(page).getByTestId("verify-result")).toContainText(VERIFY_TEXT.NOT_FOUND);
    await expect(main(page)).not.toContainText(c.student.fullName);
  });

  test("lower-case ?id= is normalised; malformed ?id= calls no API", async ({ page }) => {
    const c = mockCertificate("AVAILABLE");
    const mock = await setup(page, { certificates: [c] });
    await page.goto(verifyPagePath(c.certNo.toLowerCase()));
    // The result box, not the text: the help text also says "A valid result shows…".
    await expect(main(page).getByTestId("verify-result")).toHaveAttribute("data-status", "VALID", { timeout: 15_000 });
    expect(mock.verifies).toEqual([c.certNo]); // normalised to upper case
    mock.verifies.length = 0;
    await page.goto(verifyPagePath("not-a-cert"));
    await waitForPortal(page);
    await page.waitForTimeout(500);
    expect(mock.verifies).toEqual([]);
  });
});
