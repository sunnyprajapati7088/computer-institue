import AxeBuilder from "@axe-core/playwright";
import type { Page, TestInfo } from "@playwright/test";
import type { AttemptDto } from "@vc/shared";
import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, WRITES_SKIP_REASON } from "../support/env";
import { blockApiWrites } from "../support/phase1";
import { main } from "../support/phase2";
import { COURSE_SLUGS, applyOk, approveOk, courseBySlug, dialog, mockPortal, waitForPortal, waitHydrated } from "../support/phase3";
import {
  EXAMS_PATH,
  EXAM_BUTTON,
  MOCK_ATTEMPT_ID,
  RESULTS_PATH,
  answer,
  control,
  examCourse,
  examFor,
  examTimer,
  expect,
  mockExams,
  mockQuestions,
  mockResult,
  runnerPath,
  test,
  type ExamMockOptions,
} from "../support/phase4";

/**
 * axe-core (WCAG 2.0/2.1 A + AA) on the Phase 4 pages, desktop + mobile. Fails on serious/critical violations.
 * 1. Mocked (read-only): /dashboard/exams (+ start dialog), the runner (+ submit dialog), the result view,
 *    /dashboard/results.
 * 2. Real stack (ALLOW_WRITES=1 + QA_ADMIN_*): list, runner, result view, results page.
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

async function setup(page: Page, opts: ExamMockOptions = {}) {
  await blockApiWrites(page);
  await mockPortal(page);
  return mockExams(page, opts);
}

const finishedResult = () => mockResult({ id: MOCK_ATTEMPT_ID, courseName: courseBySlug(COURSE_SLUGS[0]).name }, [0, 0, 1, null, 0]);

test.describe("Accessibility: exam pages (mocked) @phase4 @a11y", () => {
  test("axe: /dashboard/exams and its start dialog", async ({ page }, testInfo) => {
    await setup(page, { started: false });
    await page.goto(EXAMS_PATH);
    await axe(page, testInfo);
    const start = control(main(page), EXAM_BUTTON.start);
    await waitHydrated(start);
    await start.click();
    await expect(dialog(page)).toBeVisible();
    await axe(page, testInfo);
  });

  test("axe: the runner and its submit dialog", async ({ page }, testInfo) => {
    const qs = mockQuestions(5);
    await setup(page, { questions: qs });
    await page.goto(runnerPath(MOCK_ATTEMPT_ID));
    await expect(examTimer(page)).toBeVisible({ timeout: 15_000 });
    await waitHydrated(main(page).getByRole("radio").first());
    await answer(page, qs[0], 1);
    await axe(page, testInfo);
    await control(main(page), EXAM_BUTTON.submit).click();
    await expect(dialog(page)).toBeVisible();
    await axe(page, testInfo);
  });

  test("axe: the result view", async ({ page }, testInfo) => {
    await setup(page, { finished: finishedResult() });
    await page.goto(runnerPath(MOCK_ATTEMPT_ID));
    await expect(main(page)).toContainText("%");
    await axe(page, testInfo);
  });

  test("axe: /dashboard/results", async ({ page }, testInfo) => {
    await setup(page, { started: false, results: [finishedResult()] });
    await page.goto(RESULTS_PATH);
    await expect(main(page)).toContainText("%");
    await axe(page, testInfo);
  });
});

test.describe("Accessibility: exam pages (real student) @phase4 @a11y", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  test("axe: list, runner, result view, results page", async ({ page, studentClient, student, admin }, testInfo) => {
    test.setTimeout(90_000);
    expect(student.regNo).toBeTruthy();
    const slug = examCourse();
    const admission = await approveOk(admin, (await applyOk(studentClient, { courseSlug: slug })).id);
    const exam = await examFor(studentClient, admission.id, slug);
    await page.goto(EXAMS_PATH);
    await axe(page, testInfo);
    const res = await studentClient.request.fetch(studentClient.url(`/me/exams/${exam.examId}/attempts`), {
      method: "POST",
      headers: await studentClient.csrfHeaders(),
      data: {},
    });
    const a = (await res.json()) as AttemptDto;
    await page.goto(runnerPath(a.id));
    await expect(examTimer(page)).toBeVisible({ timeout: 15_000 });
    await axe(page, testInfo);
    await studentClient.request.fetch(studentClient.url(`/me/attempts/${a.id}/submit`), {
      method: "POST",
      headers: await studentClient.csrfHeaders(),
      data: { answers: [] },
    });
    await page.goto(runnerPath(a.id));
    await expect(main(page)).toContainText("%");
    await axe(page, testInfo);
    await page.goto(RESULTS_PATH);
    await axe(page, testInfo);
  });
});
