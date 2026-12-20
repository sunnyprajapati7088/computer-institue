import type { Page } from "@playwright/test";
import { EXAM_RULES, type AdmissionDetailDto } from "@vc/shared";
import { blockApiWrites } from "../support/phase1";
import { main } from "../support/phase2";
import { COURSE_SLUGS, courseBySlug, dialog, fakeDetail, mockPortal, waitForPortal, waitHydrated } from "../support/phase3";
import {
  EXAMS_PATH,
  EXAM_BUTTON,
  EXAM_NOT_FOUND_TEXT,
  FAIL_TEXT,
  MOCK_ATTEMPT_ID,
  MOCK_EXAM_ID,
  NO_EXAMS_TEXT,
  NO_RESULTS_TEXT,
  PASS_TEXT,
  RESULTS_PATH,
  UNAVAILABLE_TEXT,
  answer,
  cardFor,
  control,
  currentQuestion,
  examTimer,
  expect,
  expectValidAnswersBody,
  gotoQuestion,
  gradeText,
  isSubmitPost,
  mockExamSummary,
  mockExams,
  mockQuestions,
  mockResult,
  openPalette,
  optionRadio,
  palette,
  paletteItem,
  percentText,
  runnerPath,
  scoreText,
  test,
  timerSeconds,
  toAttemptSummary,
  warnsBeforeUnload,
  type ExamMock,
  type ExamMockOptions,
  expectVisibleText,
  expectNoVisibleText,
} from "../support/phase4";

/**
 * Phase 4 exam UI, READ-ONLY: every write to /api/v1 is blocked or mocked (blockApiWrites first, then mockPortal,
 * then mockExams: later routes win), the logged-in student/admin is faked (forged vc_session + GET mocks). Safe
 * against any server. Desktop + mobile.
 *
 * UI ASSUMPTIONS (PM: align with apps/web; full list in the header of support/phase4.ts):
 *  - Routes /dashboard/exams, /dashboard/results, runner + result view at /dashboard/exams/<attemptId>.
 *  - List cards contain the course name; Start (/^(start|begin|take)/), Continue (/^(continue|resume)/) as button or
 *    link; FINISHED shows grade + percent; UNAVAILABLE shows UNAVAILABLE_TEXT; empty → NO_EXAMS_TEXT + link to
 *    /dashboard/admission.
 *  - Start opens a dialog with the rules (duration "15 min…", question count, pass mark "40%"); cancel sends nothing.
 *  - Runner: role="timer" countdown (mm:ss) from deadlineAt - serverNow; one question per screen in a radiogroup;
 *    Next / Previous buttons; a palette = navigation named /question/i with one button per question number
 *    (on mobile it may open from a "Questions" button); a "saved" status after autosave; Submit → confirm dialog
 *    stating the number of unanswered questions; timer 0 → one automatic submit; 409 on submit → shows the result.
 *  - Result view / results page: "score / total" (or "score out of total"), percent with %, grade, PASS/FAIL words.
 *  - beforeunload is cancelled while IN_PROGRESS only.
 *  - Admin detail /admin/admissions/<id>: attempt card (score/total, percent, grade) + Reset button → dialog.
 */

async function setup(page: Page, opts: ExamMockOptions = {}, role: "STUDENT" | "ADMIN" = "STUDENT", admissions: AdmissionDetailDto[] = []): Promise<ExamMock> {
  await blockApiWrites(page);
  await mockPortal(page, { role, admissions });
  return mockExams(page, opts);
}

async function openRunner(page: Page, attemptId = MOCK_ATTEMPT_ID): Promise<void> {
  const res = await page.goto(runnerPath(attemptId));
  expect(res?.status(), "HTTP status").toBe(200);
  await waitForPortal(page);
  await expect(examTimer(page)).toBeVisible({ timeout: 15_000 });
  await waitHydrated(main(page).getByRole("radio").first());
}

async function openList(page: Page, path = EXAMS_PATH): Promise<void> {
  const res = await page.goto(path);
  expect(res?.status(), "HTTP status").toBe(200);
  await waitForPortal(page);
}

/** Wait (real time) for an autosave PUT that sets this question to this index. */
async function expectSaved(mock: ExamMock, questionId: string, index: number | null): Promise<void> {
  await expect
    .poll(() => mock.saves.some((s) => s.body.answers?.some((a) => a.questionId === questionId && a.selectedIndex === index)), {
      timeout: (EXAM_RULES.autosaveSeconds + 5) * 1000,
      message: `no autosave PUT with ${questionId} = ${index}`,
    })
    .toBe(true);
}

async function openSubmitDialog(page: Page): Promise<void> {
  await control(main(page), EXAM_BUTTON.submit).click();
  await expect(dialog(page)).toBeVisible();
}

/* ============================================================== exams list */

test.describe("Exams list (UI, mocked, no writes) @phase4", () => {
  test("no exams: an empty-state message and a link to My Admission", async ({ page }) => {
    await setup(page, { exams: [], started: false });
    await openList(page);
    await expect(main(page).getByText(NO_EXAMS_TEXT).first()).toBeVisible();
    // The empty state's own link (the portal menu also links to My Admission).
    await expect(main(page).locator('a[href="/dashboard/admission"], a[href^="/dashboard/admission?"]').filter({ hasText: /admission/i }).filter({ visible: true }).last()).toBeVisible();
  });

  test("AVAILABLE / IN_PROGRESS / FINISHED / UNAVAILABLE cards", async ({ page }) => {
    const [s1, s2, s3, s4] = COURSE_SLUGS;
    const finished = mockResult(
      { id: "qa-mock-attempt-fin", courseName: courseBySlug(s3).name },
      [0, 0, 0, 1, null],
    );
    const exams = [
      mockExamSummary("AVAILABLE", { examId: "qa-exam-1", courseSlug: s1 }),
      mockExamSummary("IN_PROGRESS", {
        examId: "qa-exam-2",
        courseSlug: s2,
        attemptId: "qa-mock-attempt-ip",
        deadlineAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      }),
      mockExamSummary("FINISHED", { examId: "qa-exam-3", courseSlug: s3, attemptId: finished.attemptId, result: finished }),
      mockExamSummary("UNAVAILABLE", { examId: "qa-exam-4", courseSlug: s4, questionCount: 0 }),
    ];
    await setup(page, { exams, started: false });
    await openList(page);

    const available = cardFor(page, courseBySlug(s1).name);
    await expect(control(available, EXAM_BUTTON.start)).toBeVisible();

    const inProgress = cardFor(page, courseBySlug(s2).name);
    const cont = control(inProgress, EXAM_BUTTON.continue);
    await expect(cont).toBeVisible();
    await expect(control(inProgress, EXAM_BUTTON.start)).toHaveCount(0);

    const done = cardFor(page, courseBySlug(s3).name);
    await expectVisibleText(done, percentText(finished.percent));
    await expectVisibleText(done, gradeText(finished.grade));
    await expect(control(done, EXAM_BUTTON.start)).toHaveCount(0);
    await expect(control(done, EXAM_BUTTON.continue)).toHaveCount(0);

    const unavailable = cardFor(page, courseBySlug(s4).name);
    await expect(unavailable).toContainText(UNAVAILABLE_TEXT);
    await expect(control(unavailable, EXAM_BUTTON.start)).toHaveCount(0);

    // Continue opens the runner of that attempt.
    await cont.click();
    await page.waitForURL((u) => u.pathname === runnerPath("qa-mock-attempt-ip"));
  });

  test("Start opens a confirm dialog with the rules; Cancel sends nothing; Confirm POSTs once and opens the runner", async ({ page }) => {
    const mock = await setup(page, { started: false });
    await openList(page);
    const exam = mockExamSummary("AVAILABLE");
    const card = cardFor(page, exam.courseName);
    const start = control(card, EXAM_BUTTON.start);
    await waitHydrated(start);

    await start.click();
    const dlg = dialog(page);
    await expect(dlg).toBeVisible();
    await expect(dlg).toContainText(new RegExp(`\\b${exam.durationMin}\\s*(min|minutes|मिनट)`, "i"));
    await expect(dlg).toContainText(new RegExp(`\\b${exam.questionCount}\\b`));
    await expect(dlg).toContainText(new RegExp(`\\b${exam.passPercent}\\s*%`));
    await dlg.getByRole("button", { name: EXAM_BUTTON.cancel }).first().click();
    await expect(dlg).toBeHidden();
    expect(mock.starts).toEqual([]);

    await start.click();
    await dialog(page).getByRole("button", { name: EXAM_BUTTON.confirmStart }).first().click();
    await page.waitForURL((u) => u.pathname === runnerPath(MOCK_ATTEMPT_ID), { timeout: 15_000 });
    expect(mock.starts).toEqual([MOCK_EXAM_ID]);
    await expect(examTimer(page)).toBeVisible();
  });
});

/* ============================================================== runner */

test.describe("Exam runner (UI, mocked, no writes) @phase4", () => {
  for (const [label, offset] of [
    ["server 2 h AHEAD of the client", 2 * 3600_000],
    ["server 2 h BEHIND the client", -2 * 3600_000],
  ] as const) {
    test(`timer counts from the server clock (${label}): 10 min left → ~10:00`, async ({ page }) => {
      const mock = await setup(page, { serverOffsetMs: offset, remainingSec: 600 });
      await openRunner(page);
      const secs = await timerSeconds(page);
      expect(secs, "shown time comes from deadlineAt - serverNow, not the client clock").toBeGreaterThan(540);
      expect(secs).toBeLessThanOrEqual(600);
      // Counting down.
      await expect.poll(() => timerSeconds(page), { timeout: 5_000 }).toBeLessThan(secs);
      expect(mock.submits, "no auto-submit").toEqual([]);
    });
  }

  test("question navigation: Next / Previous and the palette", async ({ page }) => {
    const qs = mockQuestions(5);
    await setup(page, { questions: qs });
    await openRunner(page);
    await expect(currentQuestion(page)).toContainText(qs[0].text);
    await control(main(page), EXAM_BUTTON.next).click();
    await expect(currentQuestion(page)).toContainText(qs[1].text);
    await control(main(page), EXAM_BUTTON.prev).click();
    await expect(currentQuestion(page)).toContainText(qs[0].text);

    await openPalette(page);
    for (let n = 1; n <= qs.length; n++) await expect(paletteItem(page, n), `palette item ${n}`).toBeVisible();
    await gotoQuestion(page, 4, qs[3]);
    await expect(currentQuestion(page)).not.toContainText(qs[0].text);
  });

  test("radio group works with the keyboard (Space selects, arrows move the choice)", async ({ page }) => {
    const qs = mockQuestions(3);
    await setup(page, { questions: qs });
    await openRunner(page);
    const [o0, o1] = [optionRadio(page, qs[0].options[0]), optionRadio(page, qs[0].options[1])];
    await o0.focus();
    await page.keyboard.press("Space");
    await expect(o0).toBeChecked();
    await page.keyboard.press("ArrowDown");
    await expect(o1).toBeChecked();
    await expect(o0).not.toBeChecked();
    await expect(currentQuestion(page)).toContainText(qs[0].text);
  });

  test("autosave: PUT with the chosen answer (valid saveAnswersSchema body), debounced, then a 'saved' status", async ({ page }) => {
    test.setTimeout(60_000);
    const qs = mockQuestions(3);
    const mock = await setup(page, { questions: qs });
    await openRunner(page);
    await answer(page, qs[0], 2);
    await expectSaved(mock, qs[0].id, 2);
    for (const s of mock.saves) expectValidAnswersBody(s.body);
    await expect(main(page).getByText(/\bsaved\b/i).filter({ visible: true }).first()).toBeVisible();

    // Three quick changes on one question → fewer PUTs than changes, and the last one wins.
    await gotoQuestion(page, 2, qs[1]);
    const before = mock.saves.length;
    for (const i of [0, 1, 3]) await optionRadio(page, qs[1].options[i]).check({ force: true });
    await expectSaved(mock, qs[1].id, 3);
    await page.waitForTimeout(1_000);
    const burst = mock.saves.slice(before).filter((s) => s.body.answers.some((a) => a.questionId === qs[1].id));
    expect(burst.length, "debounced: fewer PUTs than clicks").toBeLessThan(3);
    const last = burst[burst.length - 1].body.answers.find((a) => a.questionId === qs[1].id);
    expect(last?.selectedIndex).toBe(3);
  });

  test("reload restores answers (saved on the server), timer keeps counting from the same deadline", async ({ page }) => {
    test.setTimeout(60_000);
    const qs = mockQuestions(4);
    qs[2].selectedIndex = 3; // saved in an earlier session
    const mock = await setup(page, { questions: qs, remainingSec: 480 });
    await openRunner(page);
    await answer(page, qs[0], 1);
    await expectSaved(mock, qs[0].id, 1);
    const before = await timerSeconds(page);

    await page.reload();
    await waitForPortal(page);
    await expect(examTimer(page)).toBeVisible();
    await waitHydrated(main(page).getByRole("radio").first());
    await gotoQuestion(page, 1, qs[0]);
    await expect(optionRadio(page, qs[0].options[1])).toBeChecked();
    await gotoQuestion(page, 3, qs[2]);
    await expect(optionRadio(page, qs[2].options[3])).toBeChecked();
    const after = await timerSeconds(page);
    expect(after, "timer not reset by a reload").toBeLessThanOrEqual(before);
    expect(after).toBeGreaterThan(before - 60);
  });

  test("Submit asks for confirmation and states the unanswered count; Cancel keeps the exam", async ({ page }) => {
    const qs = mockQuestions(5);
    const mock = await setup(page, { questions: qs });
    await openRunner(page);
    await answer(page, qs[0], 0);
    await answer(page, qs[1], 1);
    await openSubmitDialog(page);
    const dlg = dialog(page);
    await expect(dlg).toContainText(/unanswered|not answered|not been answered|left/i);
    await expectVisibleText(dlg, /(^|\D)3(\D|$)/); // visible text: "Not answered\n3"
    await dlg.getByRole("button", { name: EXAM_BUTTON.cancel }).first().click();
    await expect(dlg).toBeHidden();
    expect(mock.submits).toEqual([]);
    await expect(examTimer(page)).toBeVisible();
  });

  test("double-clicking the confirm button sends ONE submit; the result is shown", async ({ page }) => {
    const qs = mockQuestions(5);
    const mock = await setup(page, { questions: qs, submitDelayMs: 800 });
    const posts: string[] = [];
    page.on("request", (r) => {
      if (isSubmitPost(r.method(), r.url())) posts.push(r.url());
    });
    await openRunner(page);
    await answer(page, qs[0], 0);
    await openSubmitDialog(page);
    await dialog(page).getByRole("button", { name: EXAM_BUTTON.confirmSubmit }).first().dblclick();
    await expectVisibleText(main(page), scoreText(1, 5), { timeout: 15_000 }); // q1 = first option, the mock's "right" one
    await page.waitForTimeout(500);
    expect(posts, "exactly one POST /submit").toHaveLength(1);
    for (const b of mock.submits) if (b) expectValidAnswersBody(b);
  });

  test("timer reaching 0 submits automatically, exactly once (page.clock)", async ({ page }) => {
    const qs = mockQuestions(3);
    const mock = await setup(page, { questions: qs, remainingSec: 20 });
    await page.clock.install();
    await openRunner(page);
    expect(await timerSeconds(page)).toBeLessThanOrEqual(20);
    await page.clock.runFor(30_000);
    await expect.poll(() => mock.submits.length, { timeout: 10_000 }).toBe(1);
    await page.clock.runFor(30_000);
    expect(mock.submits.length, "no second automatic submit").toBe(1);
    await expectVisibleText(main(page), scoreText(0, 3), { timeout: 10_000 });
    await expect(main(page).getByRole("radio").filter({ visible: true })).toHaveCount(0);
  });

  test("409 on submit (already finished elsewhere) loads and shows the result", async ({ page }) => {
    const qs = mockQuestions(5);
    const mock = await setup(page, { questions: qs, submitStatus: 409 });
    await openRunner(page);
    await answer(page, qs[0], 0);
    await answer(page, qs[1], 0);
    await openSubmitDialog(page);
    await dialog(page).getByRole("button", { name: EXAM_BUTTON.confirmSubmit }).first().click();
    await expect.poll(() => mock.result?.score).toBeDefined();
    await expectVisibleText(main(page), scoreText(mock.result!.score, 5), { timeout: 15_000 });
    await expectVisibleText(main(page), percentText(mock.result!.percent));
  });

  test("result view: score, percent, grade, pass/fail, and never a correct answer", async ({ page }) => {
    const qs = mockQuestions(5);
    const r = mockResult(
      { id: MOCK_ATTEMPT_ID, courseName: courseBySlug(COURSE_SLUGS[0]).name },
      [0, 0, 0, 1, null],
    );
    await setup(page, { questions: qs, finished: r });
    const res = await page.goto(runnerPath(MOCK_ATTEMPT_ID));
    expect(res?.status()).toBe(200);
    await waitForPortal(page);
    const m = main(page);
    await expectVisibleText(m, scoreText(r.score, r.total));
    await expectVisibleText(m, percentText(r.percent));
    await expectVisibleText(m, gradeText(r.grade));
    await expectVisibleText(m, r.passed ? PASS_TEXT : FAIL_TEXT);
    await expect(examTimer(page)).toHaveCount(0);
    await expect(m.getByRole("radio")).toHaveCount(0);
    const text = (await m.textContent()) ?? "";
    // The page may say that correct answers are NOT shown; it must never state one.
    expect(text).not.toMatch(/(correct|right) answer (is|was|:)|answer key|सही उत्तर/i);
    for (const q of qs) for (const o of q.options) expect(text, `option "${o}" shown on the result`).not.toContain(o);
  });

  test("beforeunload warns while the exam is in progress, not after it is finished", async ({ page }) => {
    const qs = mockQuestions(3);
    await setup(page, { questions: qs });
    await openRunner(page);
    await answer(page, qs[0], 1);
    expect(await warnsBeforeUnload(page), "leaving mid-exam is warned").toBe(true);
    await openSubmitDialog(page);
    await dialog(page).getByRole("button", { name: EXAM_BUTTON.confirmSubmit }).first().click();
    await expectVisibleText(main(page), scoreText(0, 3), { timeout: 15_000 });
    expect(await warnsBeforeUnload(page), "no warning on the result").toBe(false);
  });

  test("an unknown attempt id shows a not-found message, no questions", async ({ page }) => {
    await setup(page);
    await page.goto(runnerPath("qa-unknown-attempt"));
    await waitForPortal(page);
    await expect(page.getByText(EXAM_NOT_FOUND_TEXT).first()).toBeVisible();
    await expect(main(page).getByRole("radio")).toHaveCount(0);
  });
});

/* ============================================================== results page */

test.describe("Results page (UI, mocked) @phase4", () => {
  test("lists each result: course, score / total, percent, grade, pass or fail", async ({ page }) => {
    const passed = mockResult({ id: "qa-r-1", courseName: courseBySlug(COURSE_SLUGS[1]).name }, [0, 0, 0, 0, 1]);
    const failed = mockResult({ id: "qa-r-2", courseName: courseBySlug(COURSE_SLUGS[2]).name }, [0, 1, 1, 1, null]);
    await setup(page, { started: false, results: [passed, failed] });
    await openList(page, RESULTS_PATH);
    for (const r of [passed, failed]) {
      const card = cardFor(page, r.courseName);
      await expect(card).toBeVisible();
      await expectVisibleText(card, scoreText(r.score, r.total));
      await expectVisibleText(card, percentText(r.percent));
      await expectVisibleText(card, gradeText(r.grade));
      await expectVisibleText(card, r.passed ? PASS_TEXT : FAIL_TEXT);
    }
  });

  test("no results: an empty-state message", async ({ page }) => {
    await setup(page, { started: false, exams: [] });
    await openList(page, RESULTS_PATH);
    await expect(main(page).getByText(NO_RESULTS_TEXT).first()).toBeVisible();
  });
});

/* ============================================================== admin attempt card */

test.describe("Admin: attempt card and reset (UI, mocked admin) @phase4", () => {
  test("the admission detail shows the attempt; Reset asks first, Cancel sends nothing, Confirm POSTs the reset", async ({ page }) => {
    const qs = mockQuestions(5);
    const now = new Date().toISOString();
    const fake = { id: MOCK_ATTEMPT_ID, courseName: courseBySlug(COURSE_SLUGS[0]).name, status: "SUBMITTED" as const, startedAt: now, deadlineAt: now, questions: qs };
    const r = mockResult(fake, [0, 0, 1, null, null]);
    const d = fakeDetail({ status: "APPROVED" }, { courseSlug: COURSE_SLUGS[0] });
    d.attempt = toAttemptSummary(fake, r);
    const mock = await setup(page, { started: false }, "ADMIN", [d]);
    // Reset removes the attempt from the detail (as the API does), so the card updates.
    await page.route("**/api/v1/admin/attempts/*/reset", async (route) => {
      mock.resets.push(MOCK_ATTEMPT_ID);
      delete d.attempt;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    });

    const res = await page.goto(`/admin/admissions/${encodeURIComponent(d.id)}`);
    expect(res?.status()).toBe(200);
    await waitForPortal(page);
    const m = main(page);
    await expectVisibleText(m, scoreText(r.score, r.total));
    await expectVisibleText(m, percentText(r.percent));
    await expectVisibleText(m, gradeText(r.grade));

    const reset = control(m, EXAM_BUTTON.reset);
    await waitHydrated(reset);
    await reset.click();
    await expect(dialog(page)).toBeVisible();
    await dialog(page).getByRole("button", { name: EXAM_BUTTON.cancel }).first().click();
    expect(mock.resets).toEqual([]);

    await reset.click();
    await dialog(page).getByRole("button", { name: EXAM_BUTTON.confirmReset }).first().click();
    await expect.poll(() => mock.resets).toEqual([MOCK_ATTEMPT_ID]);
    await expectNoVisibleText(m, scoreText(r.score, r.total), { timeout: 10_000 });
  });
});

/* ============================================================== route protection */

test.describe("Exam routes while logged out @phase4", () => {
  for (const path of [EXAMS_PATH, RESULTS_PATH, runnerPath("qa-any-attempt")]) {
    test(`${path} while logged out → /login?next=…`, async ({ page }) => {
      await page.goto(path);
      await page.waitForURL((u) => u.pathname === "/login", { timeout: 15_000 });
      expect(new URL(page.url()).searchParams.get("next")).toBe(path);
    });
  }

  test("the palette and runner never render for a student without that attempt (mocked 404)", async ({ page }) => {
    await setup(page, { started: false });
    await page.goto(runnerPath(MOCK_ATTEMPT_ID));
    await waitForPortal(page);
    await expect(page.getByText(EXAM_NOT_FOUND_TEXT).first()).toBeVisible();
    await expect(palette(page)).toHaveCount(0);
  });
});
