import type { Page } from "@playwright/test";
import type { AttemptDto, DashboardDto } from "@vc/shared";
import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, WRITES_SKIP_REASON } from "../support/env";
import { main } from "../support/phase2";
import { applyOk, approveOk, dialog, waitForPortal, waitHydrated } from "../support/phase3";
import {
  EXAMS_PATH,
  EXAM_BUTTON,
  FAIL_TEXT,
  PASS_TEXT,
  RESULTS_PATH,
  RUNNER_PATH_RE,
  answer,
  attemptOk,
  cardFor,
  control,
  examCourse,
  examFor,
  examTimer,
  expect,
  expectFinishedAttempt,
  expectNoAnswerKey,
  gotoQuestion,
  gradeText,
  isAnswersPut,
  isSubmitPost,
  optionRadio,
  percentText,
  results,
  runnerPath,
  scoreText,
  test,
  timerSeconds,
  expectVisibleText,
  expectNoVisibleText,
} from "../support/phase4";

/**
 * Phase 4 journeys through the real UI and the real API (desktop + mobile). Gated by ALLOW_WRITES=1 (write guard:
 * local DB, in-memory uploads, outbox mail) and QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD (to approve the admission).
 * The student is the Phase 2 `student` fixture (logged in in `page`, through WEB_URL/api); the admin approves
 * through the API (`admin`) and resets through the admin UI (`adminPage`).
 * Every JSON response the page receives from /api/v1 is scanned for answer-key fields.
 * PRECONDITION: the course used has active questions in the LOCAL test DB (QA_EXAM_COURSE, TEST_PLAN §15).
 * UI assumptions: see support/phase4.ts and phase4/exam-ui.spec.ts.
 */

/** Scan every JSON body from /api/v1 the page receives; returns the list of problems (expected empty). */
function scanPageResponses(page: Page): string[] {
  const problems: string[] = [];
  page.on("response", async (res) => {
    if (!res.url().includes("/api/v1/") || !(res.headers()["content-type"] ?? "").includes("json")) return;
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      return; // body already discarded by the browser (page reloaded / navigated); the API spec scans every body
    }
    try {
      expectNoAnswerKey(body, res.url());
    } catch (e) {
      problems.push(String((e as Error).message ?? e).slice(0, 300));
    }
  });
  return problems;
}

test.describe("Exam journey (UI, real API) @phase4", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  test("approved student: start from /dashboard/exams → answer → reload (answers + timer kept) → submit → result → results page → dashboard", async ({
    page,
    student,
    studentClient,
    admin,
  }) => {
    test.setTimeout(150_000);
    expect(student.regNo).toBeTruthy();
    const leaks = scanPageResponses(page);
    const slug = examCourse();
    const admission = await approveOk(admin, (await applyOk(studentClient, { courseSlug: slug })).id);
    const exam = await examFor(studentClient, admission.id, slug);

    // 1. Start from the list (confirm dialog with the rules).
    await page.goto(EXAMS_PATH);
    await waitForPortal(page);
    const card = cardFor(page, exam.courseName);
    const start = control(card, EXAM_BUTTON.start);
    await waitHydrated(start);
    await start.click();
    await expect(dialog(page)).toContainText(new RegExp(`\\b${exam.passPercent}\\s*%`));
    const started = page.waitForResponse((r) => r.request().method() === "POST" && /\/me\/exams\/[^/]+\/attempts$/.test(new URL(r.url()).pathname));
    await dialog(page).getByRole("button", { name: EXAM_BUTTON.confirmStart }).first().click();
    expect([200, 201]).toContain((await started).status());
    await page.waitForURL((u) => RUNNER_PATH_RE.test(u.pathname), { timeout: 15_000 });
    await expect(examTimer(page)).toBeVisible({ timeout: 15_000 });
    await waitHydrated(main(page).getByRole("radio").first());
    const attemptId = decodeURIComponent(new URL(page.url()).pathname.split("/").pop()!);
    expect(new URL(page.url()).pathname).toBe(runnerPath(attemptId));

    const a: AttemptDto = await attemptOk(studentClient, attemptId);
    expect(a.status).toBe("IN_PROGRESS");
    const t0 = await timerSeconds(page);
    expect(t0).toBeLessThanOrEqual(a.durationMin * 60);
    expect(t0).toBeGreaterThan(a.durationMin * 60 - 60);

    // 2. Answer a few questions; wait for the autosave to reach the server.
    const picks = a.questions.slice(0, Math.min(3, a.questions.length)).map((q, i) => ({ q, index: i % q.options.length }));
    for (const { q, index } of picks) await answer(page, q, index);
    await expect
      .poll(
        async () => {
          const now = await attemptOk(studentClient, attemptId);
          return picks.every(({ q, index }) => now.questions.find((x) => x.id === q.id)?.selectedIndex === index);
        },
        { timeout: 20_000, message: "answers not autosaved" },
      )
      .toBe(true);
    const tBefore = await timerSeconds(page);

    // 3. Reload mid-exam: same attempt, answers kept, timer continues (not reset to the full duration).
    await page.reload();
    await waitForPortal(page);
    await expect(examTimer(page)).toBeVisible({ timeout: 15_000 });
    await waitHydrated(main(page).getByRole("radio").first());
    expect(new URL(page.url()).pathname).toBe(runnerPath(attemptId));
    for (const { q, index } of picks) {
      await gotoQuestion(page, q.position, q);
      await expect(optionRadio(page, q.options[index])).toBeChecked();
    }
    const tAfter = await timerSeconds(page);
    expect(tAfter, "timer not reset by the reload").toBeLessThanOrEqual(tBefore);
    expect(tAfter).toBeGreaterThan(tBefore - 60);

    // 4. Submit (confirm dialog) → result view.
    const submitted = page.waitForResponse((r) => isSubmitPost(r.request().method(), r.url()));
    await control(main(page), EXAM_BUTTON.submit).click();
    await dialog(page).getByRole("button", { name: EXAM_BUTTON.confirmSubmit }).first().click();
    const res = await submitted;
    expect(res.status()).toBe(200);
    const r = expectFinishedAttempt((await res.json()) as AttemptDto);
    const m = main(page);
    await expectVisibleText(m, scoreText(r.score, r.total), { timeout: 15_000 });
    await expectVisibleText(m, percentText(r.percent));
    await expectVisibleText(m, gradeText(r.grade));
    await expectVisibleText(m, r.passed ? PASS_TEXT : FAIL_TEXT);

    // 5. Results page and API list it.
    const list = await results(studentClient);
    expect(list.map((x) => x.attemptId)).toEqual([attemptId]);
    await page.goto(RESULTS_PATH);
    await waitForPortal(page);
    const row = cardFor(page, exam.courseName);
    await expectVisibleText(row, scoreText(r.score, r.total));
    await expectVisibleText(row, gradeText(r.grade));

    // 6. Dashboard counts follow the pass mark.
    const dash = (await (await studentClient.dashboard()).json()) as DashboardDto;
    expect(dash.counts).toMatchObject(r.passed ? { activeCourses: 0, completedCourses: 1 } : { activeCourses: 1, completedCourses: 0 });
    await page.goto("/dashboard");
    await waitForPortal(page);

    // 7. The list now shows the exam as finished, with no Start.
    await page.goto(EXAMS_PATH);
    await waitForPortal(page);
    await expect(control(cardFor(page, exam.courseName), EXAM_BUTTON.start)).toHaveCount(0);

    expect(leaks, leaks.join("\n")).toEqual([]);
  });

  test("autosave PUTs reach the real API with 200 and the timer is server-based", async ({ student, page, studentClient, admin }) => {
    test.setTimeout(90_000);
    const slug = examCourse();
    const admission = await approveOk(admin, (await applyOk(studentClient, { courseSlug: slug })).id);
    const exam = await examFor(studentClient, admission.id, slug);
    const startRes = await studentClient.request.fetch(studentClient.url(`/me/exams/${exam.examId}/attempts`), {
      method: "POST",
      headers: await studentClient.csrfHeaders(),
      data: {},
    });
    expect(startRes.status()).toBe(201);
    const a = (await startRes.json()) as AttemptDto;
    await page.goto(runnerPath(a.id));
    await waitForPortal(page);
    await expect(examTimer(page)).toBeVisible({ timeout: 15_000 });
    await waitHydrated(main(page).getByRole("radio").first());
    const put = page.waitForResponse((r) => isAnswersPut(r.request().method(), r.url()), { timeout: 20_000 });
    await answer(page, a.questions[0], 1);
    expect((await put).status()).toBe(200);
    const left = (Date.parse(a.deadlineAt) - Date.parse(a.serverNow)) / 1000;
    expect(await timerSeconds(page)).toBeLessThanOrEqual(Math.ceil(left));
  });

  test("admin resets the attempt in /admin/admissions/<id>; the student can start again", async ({ student, page, studentClient, admin, adminPage }) => {
    test.setTimeout(120_000);
    const slug = examCourse();
    const admission = await approveOk(admin, (await applyOk(studentClient, { courseSlug: slug })).id);
    const exam = await examFor(studentClient, admission.id, slug);
    const start = await studentClient.request.fetch(studentClient.url(`/me/exams/${exam.examId}/attempts`), {
      method: "POST",
      headers: await studentClient.csrfHeaders(),
      data: {},
    });
    const a = (await start.json()) as AttemptDto;
    const sub = await studentClient.request.fetch(studentClient.url(`/me/attempts/${a.id}/submit`), {
      method: "POST",
      headers: await studentClient.csrfHeaders(),
      data: { answers: [] },
    });
    const r = expectFinishedAttempt((await sub.json()) as AttemptDto);

    await adminPage.goto(`/admin/admissions/${encodeURIComponent(admission.id)}`);
    await waitForPortal(adminPage);
    await expectVisibleText(main(adminPage), scoreText(r.score, r.total));
    const reset = control(main(adminPage), EXAM_BUTTON.reset);
    await waitHydrated(reset);
    const done = adminPage.waitForResponse((x) => x.request().method() === "POST" && /\/admin\/attempts\/[^/]+\/reset$/.test(new URL(x.url()).pathname));
    await reset.click();
    await dialog(adminPage).getByRole("button", { name: EXAM_BUTTON.confirmReset }).first().click();
    expect((await done).status()).toBe(200);

    await page.goto(EXAMS_PATH);
    await waitForPortal(page);
    await expect(control(cardFor(page, exam.courseName), EXAM_BUTTON.start)).toBeVisible();
  });
});
