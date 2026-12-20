import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, WRITES_SKIP_REASON } from "../support/env";
import { main } from "../support/phase2";
import { applyOk, approveOk, waitForPortal, waitHydrated } from "../support/phase3";
import { examCourse, examFor } from "../support/phase4";
import {
  CERTIFICATES_PATH,
  CERT_SKIP_REASON,
  QA_DB_ENABLED,
  VERIFY_TEXT,
  certCard,
  certDialog,
  certPanel,
  certQr,
  certView,
  certificateFor,
  certificateOk,
  certificatePath,
  confirmRestore,
  confirmRevoke,
  dateText,
  decodeQr,
  downloadButton,
  emailButton,
  expect,
  isEmailPost,
  isRestorePost,
  isRevokePost,
  onWebOrigin,
  passExam,
  reasonInput,
  releaseCertificate,
  restoreButton,
  revokeButton,
  test,
  viewLink,
} from "../support/phase5";

/**
 * Phase 5 journey through the real UI and the real API (desktop + mobile). Gated by ALLOW_WRITES=1 (write guard),
 * QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD and QA_DB_URL (LOCAL DB: answer key to pass, and releaseCertificate() to make
 * the certificate available now instead of in 7 days).
 * The student is the Phase 2 `student` fixture (logged in in `page`, through WEB_URL/api); the exam is passed through
 * the API (the exam UI is Phase 4's job); the admin revokes / restores in the admin UI (`adminPage`).
 * PRECONDITION: the course used has active questions in the LOCAL test DB (QA_EXAM_COURSE, TEST_PLAN §15).
 */

test.describe("Certificate journey (UI, real API) @phase5", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);
  test.skip(!QA_DB_ENABLED, CERT_SKIP_REASON);

  test("pass → PENDING with date → release → view → QR decodes to the verify URL → VALID → admin revokes → REVOKED → admin restores → VALID", async ({
    page,
    student,
    studentClient,
    admin,
    adminPage,
  }) => {
    test.setTimeout(180_000);
    const slug = examCourse();
    const admission = await approveOk(admin, (await applyOk(studentClient, { courseSlug: slug })).id);
    const exam = await examFor(studentClient, admission.id, slug);
    await passExam(studentClient, exam.examId);
    const pending = await certificateFor(studentClient, slug);
    expect(pending.status).toBe("PENDING");

    // 1. My Certificates: PENDING with the release date.
    await page.goto(CERTIFICATES_PATH);
    await waitForPortal(page);
    const card = certCard(page, exam.courseName);
    await expect(card).toHaveAttribute("data-status", "PENDING", { timeout: 15_000 });
    await expect(card).toContainText(dateText(pending.availableAt));

    // 2. Release (LOCAL DB helper) → AVAILABLE, open it from the list.
    await releaseCertificate(pending.id);
    await page.reload();
    await waitForPortal(page);
    await expect(certCard(page, exam.courseName)).toHaveAttribute("data-status", "AVAILABLE", { timeout: 15_000 });
    const link = viewLink(certCard(page, exam.courseName), pending.id);
    await waitHydrated(link);
    await link.click();
    await page.waitForURL((u) => u.pathname === certificatePath(pending.id), { timeout: 15_000 });
    await waitForPortal(page);
    const detail = await certificateOk(studentClient, pending.id);
    const view = certView(page);
    await expect(view).toBeVisible({ timeout: 15_000 });
    for (const t of [student.fullName, student.regNo, detail.certNo, detail.course.name]) await expect(view).toContainText(t);

    // 3. QR scan: decode the rendered QR and compare with data-verify-url and the API's verifyUrl.
    const qr = certQr(page);
    await expect(qr).toBeVisible();
    const dataUrl = await qr.getAttribute("data-verify-url");
    expect(dataUrl).toBe(detail.verifyUrl);
    const decoded = await decodeQr(qr);
    expect(decoded, "the QR encodes data-verify-url").toBe(dataUrl);

    // 4. Download + Email me through the UI.
    await waitHydrated(downloadButton(page));
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 20_000 }), downloadButton(page).click()]);
    expect(download.suggestedFilename()).toBe(`${detail.certNo}.pdf`);
    const emailed = page.waitForResponse((r) => isEmailPost(r.request().method(), r.url()), { timeout: 20_000 });
    await emailButton(page).click();
    expect((await emailed).status()).toBe(200);

    // 5. Open the scanned URL (on WEB_URL's origin): VALID with the student name.
    const verifyUrl = onWebOrigin(decoded);
    await page.goto(verifyUrl);
    await expect(main(page).getByTestId("verify-result")).toHaveAttribute("data-status", "VALID", { timeout: 15_000 });
    await expect(main(page).getByTestId("verify-result")).toContainText(VERIFY_TEXT.VALID);
    await expect(main(page)).toContainText(student.fullName);

    // 6. Admin revokes in /admin/admissions/<id>.
    await adminPage.goto(`/admin/admissions/${encodeURIComponent(admission.id)}`);
    await waitForPortal(adminPage);
    await expect(certPanel(adminPage)).toContainText(detail.certNo, { timeout: 15_000 });
    await waitHydrated(revokeButton(adminPage));
    await revokeButton(adminPage).click();
    await expect(certDialog(adminPage)).toBeVisible();
    await reasonInput(adminPage).fill("QA automated test: issued in error");
    const revoked = adminPage.waitForResponse((r) => isRevokePost(r.request().method(), r.url()));
    await confirmRevoke(adminPage).click();
    expect((await revoked).status()).toBe(200);
    await expect(certPanel(adminPage)).toContainText(/REVOKED/i, { timeout: 10_000 });

    await page.goto(verifyUrl);
    await expect(main(page).getByTestId("verify-result")).toHaveAttribute("data-status", "REVOKED", { timeout: 15_000 });
    await expect(main(page).getByTestId("verify-result")).toContainText(VERIFY_TEXT.REVOKED);
    await expect(main(page)).not.toContainText(student.fullName);

    // 7. Admin restores → VALID again.
    await waitHydrated(restoreButton(adminPage));
    await restoreButton(adminPage).click();
    const restored = adminPage.waitForResponse((r) => isRestorePost(r.request().method(), r.url()));
    await confirmRestore(adminPage).click();
    expect((await restored).status()).toBe(200);
    await expect(certPanel(adminPage)).toContainText(/AVAILABLE/i, { timeout: 10_000 });

    await page.goto(verifyUrl);
    await expect(main(page).getByTestId("verify-result")).toHaveAttribute("data-status", "VALID", { timeout: 15_000 });
    await expect(main(page).getByTestId("verify-result")).toContainText(VERIFY_TEXT.VALID);
    await expect(main(page)).toContainText(student.fullName);
  });
});
