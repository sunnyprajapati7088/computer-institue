import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, WEB_URL, WRITES_SKIP_REASON } from "../support/env";
import { main } from "../support/phase2";
import { applyOk, approveOk, waitForPortal, waitHydrated } from "../support/phase3";
import { expectFinishedAttempt, nullAnswers, startOk, submitOk } from "../support/phase4";
import {
  NOTIFICATIONS_PAGE,
  TID,
  coursesOk,
  csvFile,
  dialogBox,
  confirmIn,
  examsOk,
  expect,
  field,
  menuLink,
  newCourse,
  notificationItems,
  patchCourse,
  patchExam,
  qRow,
  questionCsv,
  questionsOk,
  questionsPath,
  setField,
  submitIn,
  test,
} from "../support/phase6";

/**
 * Phase 6 journeys through the REAL UI and API (desktop + mobile). Gated by ALLOW_WRITES=1 (write guard) and
 * QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD. The admin works in `adminPage`, the student is the Phase 2 `student` fixture
 * logged in in `page`; the staff user is created by the QA admin (support/phase6.ts `staff`) and deleted afterwards.
 *
 * The course made here is switched off in `finally` (smoke/phase1 expect exactly the 13 seeded public courses: run
 * this file in a separate run from @smoke / @phase1). The public page is polled for up to 90 s (website cache 60 s).
 */

test.describe("Admin journeys (real stack) @phase6", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  test("admin creates a course (public within ~70 s) → CSV questions → student applies, is approved, sits it → admin notifies → student reads it", async ({
    page,
    student,
    studentClient,
    admin,
    adminPage,
    request,
  }) => {
    test.slow();
    test.setTimeout(300_000);
    const c = newCourse();
    try {
      // 1. Create the course in the admin UI.
      await adminPage.goto("/admin/courses");
      await waitForPortal(adminPage);
      const add = main(adminPage).getByTestId(TID.addCourse).first();
      await waitHydrated(add);
      await add.click();
      const form = adminPage.getByTestId(TID.courseForm).filter({ visible: true }).first();
      await field(form, "slug").fill(c.slug);
      await field(form, "name").fill(c.name);
      await field(form, "nameHi").fill(c.nameHi);
      await setField(form, "category", String(c.category));
      await field(form, "durationMonths").fill(String(c.durationMonths));
      await field(form, "fee").fill(String(c.fee));
      await field(form, "description").fill(c.description);
      const created = adminPage.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/admin/courses"));
      await submitIn(form).click();
      expect((await created).status()).toBe(201);
      await expect(main(adminPage).locator(`[data-testid="${TID.courseRow}"][data-slug="${c.slug}"]`)).toBeVisible({ timeout: 15_000 });
      const course = (await coursesOk(admin)).find((x) => x.slug === c.slug)!;
      expect(course.examId).toBeTruthy();

      // 2. It reaches the public course page within the website cache window.
      await expect
        .poll(
          async () => {
            const res = await request.get(`${WEB_URL}/courses/${c.slug}`);
            return res.status() === 200 && (await res.text()).includes(c.name);
          },
          { timeout: 90_000, intervals: [5_000], message: `/courses/${c.slug} never showed the new course` },
        )
        .toBe(true);

      // 3. Questions by CSV import (dry-run preview, then commit) in the admin UI.
      await adminPage.goto(questionsPath(course.examId!));
      await waitForPortal(adminPage);
      const box = main(adminPage).getByTestId(TID.csvImport).first();
      const input = box.locator('input[type="file"]').first();
      await waitHydrated(input);
      const dry = adminPage
        .waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/questions/import") && r.url().includes("dryRun"), { timeout: 5_000 })
        .catch(() => null);
      await input.setInputFiles(csvFile(questionCsv([qRow(`${c.slug}-1`), qRow(`${c.slug}-2`), qRow(`${c.slug}-3`)])));
      if (!(await dry)) await box.getByRole("button", { name: /preview|check|validate|upload|import/i }).first().click();
      await expect(main(adminPage).getByTestId(TID.csvPreview)).toBeVisible({ timeout: 15_000 });
      const commit = adminPage.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/questions/import") && !r.url().includes("dryRun=1"));
      await main(adminPage).getByTestId(TID.csvCommit).first().click();
      expect((await commit).status()).toBe(201);
      expect((await questionsOk(admin, course.examId!)).total).toBe(3);
      await patchExam(admin, course.examId!, { isActive: true, questionCount: 3 });
      expect((await examsOk(admin)).find((e) => e.id === course.examId)).toMatchObject({ activeQuestions: 3 });

      // 4. The student applies, is approved and sits the exam.
      const admission = await approveOk(admin, (await applyOk(studentClient, { courseSlug: c.slug })).id);
      const attempt = await startOk(studentClient, course.examId!);
      expect(attempt.questions).toHaveLength(3);
      expectFinishedAttempt(await submitOk(studentClient, attempt.id, nullAnswers(attempt)));
      expect(admission.courseSlug).toBe(c.slug);

      // 5. Admin sends a notification to this student in the admin UI.
      const title = `QA journey note ${c.slug.slice(-6)}`;
      await adminPage.goto("/admin/notifications");
      await waitForPortal(adminPage);
      const nf = main(adminPage).getByTestId(TID.notificationForm);
      await waitHydrated(field(nf, "title"));
      await setField(nf, "audience", "STUDENT");
      await field(nf, "regNo").fill(student.regNo);
      await field(nf, "title").fill(title);
      await field(nf, "body").fill("Your exam result is ready. Well done for taking it.");
      const sent = adminPage.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/admin/notifications"));
      await submitIn(nf).click();
      const d = dialogBox(adminPage);
      if (await d.isVisible({ timeout: 1_500 }).catch(() => false)) await confirmIn(d).click();
      expect((await sent).status()).toBe(201);

      // 6. The student sees the unread badge, the unread item, and reads it.
      await page.goto("/dashboard");
      await waitForPortal(page);
      // The menu badge (folded away on phones) or the dashboard's own unread line, whichever is visible.
      await expect(page.locator(`[data-testid="${TID.unreadBadge}"]:visible, [data-testid="dashboard-unread"]:visible`).first()).toContainText(/[1-9]/, { timeout: 15_000 });
      await page.goto(NOTIFICATIONS_PAGE);
      await waitForPortal(page);
      const item = notificationItems(page).filter({ hasText: title }).first();
      await expect(item).toHaveAttribute("data-read", "false", { timeout: 15_000 });
      const all = main(page).getByTestId(TID.markAllRead).first();
      await waitHydrated(all);
      await all.click();
      await expect(item).toHaveAttribute("data-read", "true");
      await expect(notificationItems(page, false)).toHaveCount(0);
      await page.reload();
      await waitForPortal(page);
      await expect(notificationItems(page, false)).toHaveCount(0);
    } finally {
      await patchCourse(admin, c.slug, { isActive: false });
    }
  });

  test("a STAFF user cannot open /admin/settings (admin-only panel, no Settings in the menu)", async ({ staffPage }) => {
    await staffPage.goto("/admin");
    await waitForPortal(staffPage);
    await expect(menuLink(staffPage, "/admin/settings")).toHaveCount(0);
    await expect(menuLink(staffPage, "/admin/students").first()).toBeAttached();
    await staffPage.goto("/admin/settings");
    await waitForPortal(staffPage);
    await expect(main(staffPage).getByTestId(TID.adminOnly)).toBeVisible({ timeout: 15_000 });
    await expect(main(staffPage).getByTestId(TID.bankForm)).toHaveCount(0);
    await expect(main(staffPage).getByTestId(TID.contactForm)).toHaveCount(0);
  });
});
