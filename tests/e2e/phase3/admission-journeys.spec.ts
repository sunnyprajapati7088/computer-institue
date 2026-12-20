import type { Page } from "@playwright/test";
import type { AdmissionDto } from "@vc/shared";
import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, WRITES_SKIP_REASON } from "../support/env";
import { QA_TAG } from "../support/phase1";
import { main, pathOf } from "../support/phase2";
import {
  ADMISSION_NO_RE,
  NOT_FOUND_TEXT,
  NO_ACCESS_TEXT,
  PNG_SIGNATURE,
  adminRow,
  adminSearch,
  applyOk,
  clickDecision,
  courseBySlug,
  dialog,
  expect,
  fillAdmissionForm,
  newApiStudent,
  pickCourse,
  printPath,
  qualificationText,
  selectedCourse,
  statusRe,
  submitButton,
  test,
  waitForPortal,
  waitHydrated,
  admissionField,
} from "../support/phase3";

/**
 * Phase 3 journeys through the real UI and the real API (desktop + mobile). They create students and
 * admissions, so the whole file is gated by ALLOW_WRITES=1 (write guard: local DB, in-memory uploads, outbox).
 * Admin steps also need QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD (admin seeded into the LOCAL DB only).
 * The student is the Phase 2 `student` fixture (logged in in `page`); the admin uses `adminPage` (its own
 * browser context with the same device emulation).
 *
 * UI assumptions: see support/phase3.ts and phase3/admission-ui.spec.ts. In addition:
 *  - /dashboard (Phase 2 "My Admission" card) shows the latest Admission No and its status word.
 *  - The print page shows the student's photo as an <img> inside <main>.
 */

const isDecision = (action: "approve" | "reject") => (r: { request(): { method(): string }; url(): string }) =>
  r.request().method() === "POST" && /\/admin\/admissions\/[^/]+\/(approve|reject)$/.test(new URL(r.url()).pathname) && r.url().endsWith(`/${action}`);

/** Admin UI: find the admission and approve (confirming a dialog if one opens). Returns the response status. */
async function approveInUi(adminPage: Page, admissionNo: string, remarks?: string): Promise<number> {
  await adminPage.goto("/admin/admissions");
  await waitForPortal(adminPage);
  await adminSearch(adminPage, admissionNo);
  const done = adminPage.waitForResponse(isDecision("approve"));
  await clickDecision(adminPage, admissionNo, "approve");
  const dlg = dialog(adminPage);
  if (await dlg.isVisible({ timeout: 1_500 }).catch(() => false)) {
    if (remarks) {
      const box = dlg.locator('[name="remarks"]');
      if (await box.count()) await box.fill(remarks);
    }
    await dlg.getByRole("button", { name: /^(approve|confirm|yes)/i }).first().click();
  }
  return (await done).status();
}

test.describe("Admission journeys (UI, real API) @phase3", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("student applies via /dashboard/admission/new?course= → print page (Admission No, Reg No, course, PENDING) → My Admission", async ({
    page,
    student,
  }) => {
    test.setTimeout(90_000);
    const slug = pickCourse();
    const course = courseBySlug(slug);
    await page.goto(`/dashboard/admission/new?course=${slug}`);
    await waitHydrated(admissionField(page, "qualification"));
    await waitForPortal(page);
    await expect.poll(() => selectedCourse(page)).toBe(slug);
    // Personal details are prefilled from the profile.
    await expect(main(page)).toContainText(student.fullName);
    await expect(main(page)).toContainText(student.regNo);
    expect(await page.content(), "full Aadhaar never on the page").not.toContain(student.aadhaar);

    const q = qualificationText("journey");
    await fillAdmissionForm(page, { qualification: q, signature: PNG_SIGNATURE });
    const created = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/me/admissions"));
    await submitButton(page).click();
    const res = await created;
    expect(res.status(), await res.text()).toBe(201);
    const a = (await res.json()) as AdmissionDto;
    expect(a.admissionNo).toMatch(ADMISSION_NO_RE);

    await page.waitForURL((u) => u.pathname === printPath(a.id), { timeout: 15_000 });
    await waitForPortal(page);
    const m = main(page);
    await expect(m).toContainText(a.admissionNo);
    await expect(m).toContainText(student.regNo);
    await expect(m).toContainText(course.name);
    await expect(m).toContainText(student.fullName);
    await expect(m).toContainText(q);
    await expect(m.getByText(statusRe("PENDING")).first()).toBeVisible();
    await expect(m.locator("img").first(), "student photo on the form").toBeVisible();
    const html = await page.content();
    expect(html, "full Aadhaar never on the print page").not.toContain(student.aadhaar);

    await page.goto("/dashboard/admission");
    await waitForPortal(page);
    await expect(main(page)).toContainText(a.admissionNo);
    await expect(main(page).getByText(statusRe("PENDING")).first()).toBeVisible();
    await expect(main(page).locator(`a[href$="${printPath(a.id)}"]`).first()).toBeVisible();

    await page.goto("/dashboard");
    await waitForPortal(page);
    await expect(main(page)).toContainText(a.admissionNo);
  });

  test("student B opening student A's print page sees not found (IDOR)", async ({ page, student, playwright, request }) => {
    const a = await newApiStudent(playwright, request, "idor-ui");
    try {
      const adm = await applyOk(a.client, { courseSlug: pickCourse() });
      expect(student.regNo).not.toBe(a.student.regNo);
      await page.goto(printPath(adm.id));
      await waitForPortal(page);
      await expect(page.getByText(NOT_FOUND_TEXT).first()).toBeVisible();
      const html = await page.content();
      expect(html).not.toContain(adm.admissionNo);
      expect(html).not.toContain(a.student.regNo);
      expect(html).not.toContain(a.student.fullName);
    } finally {
      await a.ctx.dispose();
    }
  });

  test("a logged-in student opening /admin/admissions sees a no-access message", async ({ page, student }) => {
    expect(student.regNo).toBeTruthy();
    await page.goto("/admin/admissions");
    await expect(page.getByText(NO_ACCESS_TEXT).first()).toBeVisible({ timeout: 15_000 });
    await expect(main(page).getByRole("button", { name: /^(approve|reject)/i })).toHaveCount(0);
  });
});

test.describe("Admission journeys with an admin (UI, real API) @phase3", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  test("admin approves in /admin/admissions → student dashboard shows APPROVED", async ({ page, student, studentClient, adminPage }) => {
    test.setTimeout(90_000);
    expect(student.regNo).toBeTruthy();
    const a = await applyOk(studentClient, { courseSlug: pickCourse() });

    expect(await approveInUi(adminPage, a.admissionNo, `${QA_TAG} approved in UI`)).toBe(200);
    await expect(adminRow(adminPage, a.admissionNo).getByText(statusRe("APPROVED")).first()).toBeVisible();

    await page.goto("/dashboard");
    await waitForPortal(page);
    await expect(main(page)).toContainText(a.admissionNo);
    await expect(main(page).getByText(statusRe("APPROVED")).first()).toBeVisible();
    await page.goto("/dashboard/admission");
    await waitForPortal(page);
    await expect(main(page).getByText(statusRe("APPROVED")).first()).toBeVisible();
    expect(pathOf(page)).toBe("/dashboard/admission");
  });

  test("admin rejects with a reason (dialog) → student sees REJECTED and the reason", async ({ page, student, studentClient, adminPage }) => {
    test.setTimeout(90_000);
    expect(student.regNo).toBeTruthy();
    const a = await applyOk(studentClient, { courseSlug: pickCourse() });

    await adminPage.goto("/admin/admissions");
    await waitForPortal(adminPage);
    await adminSearch(adminPage, a.admissionNo);
    await clickDecision(adminPage, a.admissionNo, "reject");
    const dlg = dialog(adminPage);
    await expect(dlg).toBeVisible();
    const confirm = dlg.getByRole("button", { name: /^(reject|confirm|submit|yes)/i }).first();
    // Empty reason is refused before anything is sent.
    let posted = false;
    const onReq = (r: { method(): string; url(): string }) => {
      if (r.method() === "POST" && r.url().endsWith(`/reject`)) posted = true;
    };
    adminPage.on("request", onReq);
    await confirm.click();
    await expect(dlg.getByText("Please give a reason").first()).toBeVisible();
    expect(posted).toBe(false);
    adminPage.off("request", onReq);

    const reason = `${QA_TAG} please bring your marksheet`;
    await dlg.locator('[name="remarks"]').fill(reason);
    const done = adminPage.waitForResponse(isDecision("reject"));
    await confirm.click();
    expect((await done).status()).toBe(200);
    await expect(adminRow(adminPage, a.admissionNo).getByText(statusRe("REJECTED")).first()).toBeVisible();

    await page.goto("/dashboard/admission");
    await waitForPortal(page);
    await expect(main(page)).toContainText(a.admissionNo);
    await expect(main(page).getByText(statusRe("REJECTED")).first()).toBeVisible();
    await expect(main(page)).toContainText(reason);
  });
});
