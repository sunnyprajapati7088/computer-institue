import { CSRF_HEADER, EXAM_RULES, gradeFor, type AdmissionDetailDto, type AttemptDto, type DashboardDto, type ResultDto } from "@vc/shared";
import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, WRITES_SKIP_REASON, api } from "../support/env";
import { csrfHeaders } from "../support/phase1";
import { applyOk, expectError, myAdmission, newApiStudent } from "../support/phase3";
import {
  answersWithCorrect,
  approveForExam,
  approvedStudent,
  attemptOk,
  examCourse,
  examFor,
  expect,
  expectExamSummary,
  expectFinishedAttempt,
  expectInProgressAttempt,
  expectNoAnswerKey,
  expectResultConsistent,
  getAttempt,
  listExams,
  listResults,
  myExams,
  nullAnswers,
  passThreshold,
  resetAttempt,
  resultKey,
  results,
  saveAnswers,
  saveOk,
  scanResponse,
  startExam,
  startOk,
  submit,
  submitOk,
  test,
  type ExamStudent,
} from "../support/phase4";
import { QA_DB_ENABLED, QA_DB_SKIP_REASON, examBank } from "../support/qa-db";

/**
 * Phase 4 exams API: contract + security (PROJECT_PLAN §1.2 online exam, §3.5 exam flow, §5 row 4, §6;
 * packages/shared api.ts "Phase 4: exams & results", saveAnswersSchema, EXAM_RULES / gradeFor). Desktop only.
 *
 * - Anonymous reads/writes (→ 401) run anywhere (writes carry a valid CSRF pair and create nothing).
 * - Everything else is gated by ALLOW_WRITES=1 (write guard: local DB, in-memory uploads, outbox mail) and needs
 *   the QA admin (QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD) to approve admissions.
 * - Pass-path tests (score > 0) read correct answers from the LOCAL test DB: QA_DB_URL (support/qa-db.ts).
 * - Deadline tests live in exam-expiry.api.spec.ts (QA_SHORT_EXAMS=1).
 * Every response read through support/phase4.ts is scanned for answer-key fields (correctIndex, answer, …).
 *
 * PRECONDITION: the course used (QA_EXAM_COURSE or a random seeded course) has >= 1 active question in the
 * LOCAL test DB; the helper fails with a clear message otherwise.
 *
 * Assumptions to confirm with Backend (from the contract, not the code):
 *  - 422 for answers: VALIDATION_FAILED; a questionId outside the attempt is also 422 (contract), not 404.
 *  - Unknown attempt / exam ids are 404 (a malformed id may be 400), never 500.
 *  - Concurrent starts: exactly one 201, the others 200 with the same attempt (or 409 is NOT acceptable while
 *    IN_PROGRESS before the deadline).
 *  - Reset of an unknown attempt → 404.
 */

const UNKNOWN_ID = "0190a0a0-0000-7000-8000-000000000000";

/* ============================================================== anonymous (safe anywhere) */

test.describe("Exams API: anonymous @phase4 @api @security", () => {
  for (const path of ["/me/exams", `/me/attempts/${UNKNOWN_ID}`, "/me/results"]) {
    test(`GET ${path} without a session → 401`, async ({ playwright }) => {
      const ctx = await playwright.request.newContext();
      await expectError(await ctx.get(api(path)), 401, "UNAUTHENTICATED");
      await ctx.dispose();
    });
  }

  test("POST/PUT exam endpoints without a session (valid CSRF pair) → 401, nothing created", async ({ playwright }) => {
    const ctx = await playwright.request.newContext();
    const headers = await csrfHeaders(ctx);
    const calls = [
      { method: "POST", path: `/me/exams/${UNKNOWN_ID}/attempts`, data: {} },
      { method: "PUT", path: `/me/attempts/${UNKNOWN_ID}/answers`, data: { answers: [] } },
      { method: "POST", path: `/me/attempts/${UNKNOWN_ID}/submit`, data: { answers: [] } },
      { method: "POST", path: `/admin/attempts/${UNKNOWN_ID}/reset`, data: {} },
    ];
    for (const c of calls) {
      await expectError(await ctx.fetch(api(c.path), { method: c.method, headers, data: c.data }), 401, "UNAUTHENTICATED");
    }
    await ctx.dispose();
  });
});

/* ============================================================== no approved admission */

test.describe("Exams API: who may sit an exam @phase4 @api", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("GET /me/exams: a student without admissions gets [] ", async ({ apiStudent }) => {
    expect(await myExams(apiStudent.client)).toEqual([]);
    expect(await results(apiStudent.client)).toEqual([]);
  });

  test("a PENDING admission is not listed; starting its exam → 403 FORBIDDEN; nothing created", async ({ playwright, request, admin }) => {
    test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);
    // A student with an approved admission tells us the exam id of the course.
    const a = await approvedStudent(playwright, request, admin, { tag: "exam-a" });
    const b = await newApiStudent(playwright, request, "exam-pending");
    try {
      await applyOk(b.client, { courseSlug: a.exam.courseSlug });
      expect(await myExams(b.client), "PENDING admissions have no exam").toEqual([]);
      const res = await startExam(b.client, a.exam.examId);
      const err = await expectError(res, 403, "FORBIDDEN");
      expect(err.error.message.length).toBeGreaterThan(0);
      expect(await myExams(b.client)).toEqual([]);
      // No admission at all: also 403.
      const c = await newApiStudent(playwright, request, "exam-none");
      await expectError(await startExam(c.client, a.exam.examId), 403, "FORBIDDEN");
      await c.ctx.dispose();
    } finally {
      await a.ctx.dispose();
      await b.ctx.dispose();
    }
  });

  test("unknown exam id → 403 or 404, never 500", async ({ apiStudent }) => {
    const res = await startExam(apiStudent.client, UNKNOWN_ID);
    expect([403, 404], await res.text()).toContain(res.status());
    const bad = await startExam(apiStudent.client, "not-a-uuid'--");
    expect([400, 403, 404, 422], await bad.text()).toContain(bad.status());
  });
});

/* ============================================================== start, save, submit */

test.describe("Exams API: attempt lifecycle @phase4 @api", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  test("GET /me/exams after approval: one AVAILABLE exam with the contract fields", async ({ examStudent }) => {
    const { exam, admission } = examStudent;
    expectExamSummary(exam);
    expect(exam.state).toBe("AVAILABLE");
    expect(exam.admissionId).toBe(admission.id);
    expect(exam.admissionNo).toBe(admission.admissionNo);
    expect(exam.courseSlug).toBe(admission.courseSlug);
    expect(exam.courseName).toBe(admission.courseName);
    expect(exam.passPercent, "seeded pass mark").toBe(EXAM_RULES.passPercent);
    expect(exam.questionCount).toBeGreaterThan(0);
    const all = await myExams(examStudent.client);
    expect(all).toHaveLength(1);
  });

  test("start → 201 IN_PROGRESS: N questions at positions 1..N, deadline = start + duration, no answer key; GET agrees", async ({
    examStudent,
  }) => {
    const { client, exam } = examStudent;
    const res = await startExam(client, exam.examId);
    const text = await scanResponse(res, "start");
    expect(res.status(), text).toBe(201);
    // Raw text check as well as the key walk: no answer-ish key anywhere.
    expect(text).not.toMatch(/"(correct\w*|is_?correct|answer(_?key|_?index)?|solution)"\s*:/i);
    const a = JSON.parse(text) as AttemptDto;
    expectInProgressAttempt(a, exam);
    expect(a.questions.every((q) => q.selectedIndex === null), "nothing answered yet").toBe(true);

    const again = await attemptOk(client, a.id);
    expectInProgressAttempt(again, exam);
    expect(again.id).toBe(a.id);
    expect(again.deadlineAt).toBe(a.deadlineAt);
    expect(again.questions.map((q) => q.id)).toEqual(a.questions.map((q) => q.id));

    const [listed] = await myExams(client);
    expectExamSummary(listed);
    expect(listed).toMatchObject({ state: "IN_PROGRESS", attemptId: a.id, deadlineAt: a.deadlineAt });
  });

  test("questions = min(exams.question_count, active questions in the bank) (LOCAL DB)", async ({ examStudent }) => {
    test.skip(!QA_DB_ENABLED, QA_DB_SKIP_REASON);
    const bank = await examBank(examStudent.exam.examId);
    const n = Math.min(bank.questionCount, bank.activeQuestions);
    expect(examStudent.exam.questionCount).toBe(n);
    const a = await startOk(examStudent.client, examStudent.exam.examId);
    expect(a.questions).toHaveLength(n);
    expect(a.durationMin).toBe(bank.durationMin);
  });

  test("second start while IN_PROGRESS → 200 with the same attempt (refresh / second tab safe)", async ({ examStudent }) => {
    const { client, exam } = examStudent;
    const first = await startOk(client, exam.examId, 201);
    await saveOk(client, first.id, [{ questionId: first.questions[0].id, selectedIndex: 2 }]);
    const second = await startOk(client, exam.examId, 200);
    expectInProgressAttempt(second, exam);
    expect(second.id).toBe(first.id);
    expect(second.deadlineAt, "deadline is not reset").toBe(first.deadlineAt);
    expect(second.startedAt).toBe(first.startedAt);
    expect(second.questions.map((q) => q.id)).toEqual(first.questions.map((q) => q.id));
    expect(second.questions[0].selectedIndex, "saved answer kept").toBe(2);
  });

  test("concurrent starts → one attempt (one 201, the rest 200 with the same id)", async ({ examStudent }) => {
    const { client, exam } = examStudent;
    const responses = await Promise.all(Array.from({ length: 6 }, () => startExam(client, exam.examId)));
    const statuses = responses.map((r) => r.status());
    for (const r of responses) expect([200, 201], await r.text()).toContain(r.status());
    expect(statuses.filter((s) => s === 201), `statuses ${statuses}`).toHaveLength(1);
    const ids = new Set(await Promise.all(responses.map(async (r) => ((await r.json()) as AttemptDto).id)));
    expect(ids.size, "every response names the same attempt").toBe(1);
    const [listed] = await myExams(client);
    expect(listed.attemptId).toBe([...ids][0]);
  });

  test("save partial answers → 200 {savedAt, serverNow}; GET shows them; overwrite and clear with null", async ({ examStudent }) => {
    const { client, exam } = examStudent;
    const a = await startOk(client, exam.examId);
    const [q1, q2] = a.questions;
    const saved = await saveOk(client, a.id, [{ questionId: q1.id, selectedIndex: 1 }]);
    expect(Number.isNaN(Date.parse(saved.savedAt))).toBe(false);
    expect(Number.isNaN(Date.parse(saved.serverNow))).toBe(false);
    let now = await attemptOk(client, a.id);
    expect(now.questions[0].selectedIndex).toBe(1);
    expect(now.questions.slice(1).every((q) => q.selectedIndex === null), "only q1 answered").toBe(true);

    if (q2) await saveOk(client, a.id, [{ questionId: q2.id, selectedIndex: 3 % q2.options.length }]);
    await saveOk(client, a.id, [{ questionId: q1.id, selectedIndex: 0 }]); // partial: q2 untouched
    now = await attemptOk(client, a.id);
    expect(now.questions[0].selectedIndex).toBe(0);
    if (q2) expect(now.questions[1].selectedIndex).toBe(3 % q2.options.length);

    await saveOk(client, a.id, [{ questionId: q1.id, selectedIndex: null }]);
    now = await attemptOk(client, a.id);
    expect(now.questions[0].selectedIndex, "null clears").toBeNull();
    // An empty list is a valid no-op.
    await saveOk(client, a.id, []);
  });

  test("save: a questionId not in this attempt → 422; selectedIndex out of range / wrong type → 422", async ({ examStudent }) => {
    const { client, exam } = examStudent;
    const a = await startOk(client, exam.examId);
    const q = a.questions[0];
    await expectError(await saveAnswers(client, a.id, { answers: [{ questionId: UNKNOWN_ID, selectedIndex: 0 }] }), 422, "VALIDATION_FAILED");
    await expectError(
      await saveAnswers(client, a.id, { answers: [{ questionId: q.id, selectedIndex: 0 }, { questionId: UNKNOWN_ID, selectedIndex: 1 }] }),
      422,
      "VALIDATION_FAILED",
    );
    for (const selectedIndex of [4, -1, 1.5, "1", true]) {
      await expectError(await saveAnswers(client, a.id, { answers: [{ questionId: q.id, selectedIndex }] }), 422, "VALIDATION_FAILED");
    }
    await expectError(await saveAnswers(client, a.id, {}), 422, "VALIDATION_FAILED");
    await expectError(await saveAnswers(client, a.id, { answers: [{ selectedIndex: 0 }] }), 422, "VALIDATION_FAILED");
    const many = Array.from({ length: 201 }, () => ({ questionId: q.id, selectedIndex: 0 }));
    await expectError(await saveAnswers(client, a.id, { answers: many }), 422, "VALIDATION_FAILED");
    // Nothing above was saved.
    expect((await attemptOk(client, a.id)).questions[0].selectedIndex).toBeNull();
  });

  test("a question id of ANOTHER student's attempt → 422 (only questions of this attempt)", async ({ examStudent, playwright, request, admin }) => {
    const other = await approvedStudent(playwright, request, admin, { courseSlug: examCourse([examStudent.exam.courseSlug]), tag: "exam-other" });
    try {
      const mine = await startOk(examStudent.client, examStudent.exam.examId);
      const theirs = await startOk(other.client, other.exam.examId);
      const foreign = theirs.questions.find((q) => !mine.questions.some((m) => m.id === q.id));
      test.skip(!foreign, "both attempts drew the same questions");
      await expectError(
        await saveAnswers(examStudent.client, mine.id, { answers: [{ questionId: foreign!.id, selectedIndex: 0 }] }),
        422,
        "VALIDATION_FAILED",
      );
    } finally {
      await other.ctx.dispose();
    }
  });

  test("submit all unanswered → 200 SUBMITTED, score 0, F, failed; admission stays APPROVED; results list it", async ({ examStudent }) => {
    const { client, exam, admission } = examStudent;
    const a = await startOk(client, exam.examId);
    const done = await submitOk(client, a.id, nullAnswers(a));
    const r = expectFinishedAttempt(done, "SUBMITTED");
    expect(r).toMatchObject({ score: 0, total: a.questions.length, percent: 0, grade: "F", passed: false, passPercent: exam.passPercent });
    expect(r.courseSlug).toBe(exam.courseSlug);
    expect(r.courseName).toBe(exam.courseName);
    expect(gradeFor(0)).toBe("F");

    const ad = (await (await myAdmission(client, admission.id)).json()) as AdmissionDetailDto;
    expect(ad.status, "failing leaves the admission APPROVED").toBe("APPROVED");
    if (ad.attempt) expect(ad.attempt).toMatchObject({ id: a.id, status: "SUBMITTED", score: 0, grade: "F", passed: false });

    const dash = (await (await client.dashboard()).json()) as DashboardDto;
    expect(dash.counts).toMatchObject({ activeCourses: 1, completedCourses: 0 });

    const list = await results(client);
    expect(list).toHaveLength(1);
    expect(resultKey(list[0])).toEqual(resultKey(r));
    expectResultConsistent(list[0]);

    const [listed] = await myExams(client);
    expectExamSummary(listed);
    expect(listed.state).toBe("FINISHED");
    expect(resultKey(listed.result!)).toEqual(resultKey(r));
  });

  test("submit without a body works (the body is optional)", async ({ examStudent }) => {
    const a = await startOk(examStudent.client, examStudent.exam.examId);
    const res = await submit(examStudent.client, a.id, undefined, { noBody: true });
    expect(res.status(), await res.text()).toBe(200);
    expectFinishedAttempt((await res.json()) as AttemptDto);
  });

  test("second submit → 200 with the same result (never re-marked, even with new answers)", async ({ examStudent }) => {
    const { client, exam } = examStudent;
    const a = await startOk(client, exam.examId);
    const first = expectFinishedAttempt(await submitOk(client, a.id, nullAnswers(a)));
    const again = await submit(client, a.id, { answers: a.questions.map((q) => ({ questionId: q.id, selectedIndex: 0 })) });
    expect(again.status(), await again.text()).toBe(200);
    const second = expectFinishedAttempt((await again.json()) as AttemptDto);
    expect(resultKey(second)).toEqual(resultKey(first));
    expect(resultKey(expectFinishedAttempt(await attemptOk(client, a.id)))).toEqual(resultKey(first));
    expect(await results(client)).toHaveLength(1);
  });

  test("concurrent submits → all 200 with one identical result; one row in /me/results", async ({ examStudent }) => {
    const { client, exam } = examStudent;
    const a = await startOk(client, exam.examId);
    await saveOk(client, a.id, [{ questionId: a.questions[0].id, selectedIndex: 0 }]);
    const responses = await Promise.all(Array.from({ length: 8 }, () => submit(client, a.id)));
    for (const r of responses) expect(r.status(), await r.text()).toBe(200);
    const keys = await Promise.all(responses.map(async (r) => JSON.stringify(resultKey(expectFinishedAttempt((await r.json()) as AttemptDto)))));
    expect(new Set(keys).size, "marked exactly once").toBe(1);
    const list = await results(client);
    expect(list.filter((r) => r.attemptId === a.id)).toHaveLength(1);
  });

  test("after finishing: start → 409, save → 409, GET keeps the result", async ({ examStudent }) => {
    const { client, exam } = examStudent;
    const a = await startOk(client, exam.examId);
    const r = expectFinishedAttempt(await submitOk(client, a.id));
    await expectError(await startExam(client, exam.examId), 409, "CONFLICT");
    await expectError(await saveAnswers(client, a.id, { answers: [{ questionId: a.questions[0].id, selectedIndex: 0 }] }), 409, "CONFLICT");
    expect(resultKey(expectFinishedAttempt(await attemptOk(client, a.id)))).toEqual(resultKey(r));
  });

  test("missing / wrong CSRF on start, save and submit → 403 CSRF_FAILED; nothing changes", async ({ examStudent }) => {
    const { client, exam } = examStudent;
    await expectError(await startExam(client, exam.examId, { csrf: false }), 403, "CSRF_FAILED");
    expect((await myExams(client))[0].state, "no attempt was created").toBe("AVAILABLE");
    const wrong = await client.request.fetch(client.url(`/me/exams/${exam.examId}/attempts`), {
      method: "POST",
      headers: { [CSRF_HEADER]: "qa-wrong-token" },
      data: {},
    });
    await expectError(wrong, 403, "CSRF_FAILED");

    const a = await startOk(client, exam.examId);
    await expectError(await saveAnswers(client, a.id, { answers: [{ questionId: a.questions[0].id, selectedIndex: 1 }] }, { csrf: false }), 403, "CSRF_FAILED");
    await expectError(await submit(client, a.id, { answers: [] }, { csrf: false }), 403, "CSRF_FAILED");
    const now = await attemptOk(client, a.id);
    expect(now.status).toBe("IN_PROGRESS");
    expect(now.questions[0].selectedIndex).toBeNull();
  });

  test("results: newest first, ResultDto shape (two courses)", async ({ examStudent, admin }) => {
    const { client, exam } = examStudent;
    const a1 = await startOk(client, exam.examId);
    const r1 = expectFinishedAttempt(await submitOk(client, a1.id));
    const { exam: exam2 } = await approveForExam(client, admin, examCourse([exam.courseSlug]));
    const a2 = await startOk(client, exam2.examId);
    const r2 = expectFinishedAttempt(await submitOk(client, a2.id));
    const list = await results(client);
    expect(list.map((r) => r.attemptId)).toEqual([r2.attemptId, r1.attemptId]);
    list.forEach(expectResultConsistent);
    const exams = await myExams(client);
    expect(exams).toHaveLength(2);
    expect(exams.every((e) => e.state === "FINISHED")).toBe(true);
  });
});

/* ============================================================== IDOR */

test.describe("Exams API: IDOR (another student's attempt) @phase4 @api @security", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  test("B cannot GET / PUT answers / submit A's attempt (404, none of A's data); A's attempt is unchanged", async ({
    examStudent: a,
    apiStudent: b,
  }) => {
    const attempt = await startOk(a.client, a.exam.examId);
    await saveOk(a.client, attempt.id, [{ questionId: attempt.questions[0].id, selectedIndex: 2 }]);

    const get = await getAttempt(b.client, attempt.id);
    const getText = await get.text();
    await expectError(get, 404, "NOT_FOUND");
    for (const q of attempt.questions) expect(getText).not.toContain(q.text);

    await expectError(await saveAnswers(b.client, attempt.id, { answers: [{ questionId: attempt.questions[0].id, selectedIndex: 0 }] }), 404, "NOT_FOUND");
    await expectError(await submit(b.client, attempt.id), 404, "NOT_FOUND");

    const still = await attemptOk(a.client, attempt.id);
    expect(still.status, "A's attempt not submitted by B").toBe("IN_PROGRESS");
    expect(still.questions[0].selectedIndex, "A's answer not overwritten by B").toBe(2);
    expect(await results(b.client)).toEqual([]);
    expect(await myExams(b.client)).toEqual([]);

    // After A finishes, B still cannot read A's result.
    await submitOk(a.client, attempt.id);
    await expectError(await getAttempt(b.client, attempt.id), 404, "NOT_FOUND");
    expect(await results(b.client)).toEqual([]);
  });

  test("unknown / malformed attempt ids → 404 (400), never 500", async ({ apiStudent }) => {
    for (const id of [UNKNOWN_ID, "1", "../admin", "' OR 1=1--"]) {
      const res = await getAttempt(apiStudent.client, id);
      expect([400, 404], `${id}: ${await res.text()}`).toContain(res.status());
    }
  });
});

/* ============================================================== pass path (needs the LOCAL DB answer key) */

test.describe("Exams API: grading with known answers (LOCAL DB) @phase4 @api", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);
  test.skip(!QA_DB_ENABLED, QA_DB_SKIP_REASON);

  test("all correct → 100 %, A+, passed; admission COMPLETED; dashboard completed 1 / active 0", async ({ examStudent }) => {
    const { client, exam, admission } = examStudent;
    const a = await startOk(client, exam.examId);
    const done = await submitOk(client, a.id, await answersWithCorrect(a, a.questions.length));
    const r = expectFinishedAttempt(done);
    expect(r).toMatchObject({ score: a.questions.length, total: a.questions.length, percent: 100, grade: "A+", passed: true });
    const ad = (await (await myAdmission(client, admission.id)).json()) as AdmissionDetailDto;
    expect(ad.status, "passing marks the admission COMPLETED").toBe("COMPLETED");
    const dash = (await (await client.dashboard()).json()) as DashboardDto;
    expect(dash.counts).toMatchObject({ totalCourses: 1, activeCourses: 0, completedCourses: 1 });
    const [listed] = await myExams(client);
    expect(listed.state, "COMPLETED admissions keep their exam listed").toBe("FINISHED");
    expect(listed.result?.passed).toBe(true);
  });

  test("exactly the pass mark passes; one fewer fails (40 % rule, server-side)", async ({ examStudent, playwright, request, admin }) => {
    const { client, exam } = examStudent;
    const a = await startOk(client, exam.examId);
    const n = a.questions.length;
    const k = passThreshold(n, exam.passPercent);
    const r = expectFinishedAttempt(await submitOk(client, a.id, await answersWithCorrect(a, k)));
    expect(r.score).toBe(k);
    expect(r.percent).toBeGreaterThanOrEqual(exam.passPercent);
    expect(r.passed).toBe(true);

    test.skip(k === 0, "pass mark is 0 questions");
    const other = await approvedStudent(playwright, request, admin, { courseSlug: exam.courseSlug, tag: "exam-below" });
    try {
      const b = await startOk(other.client, other.exam.examId);
      const kb = passThreshold(b.questions.length, other.exam.passPercent) - 1;
      const rb = expectFinishedAttempt(await submitOk(other.client, b.id, await answersWithCorrect(b, kb)));
      expect(rb.score).toBe(kb);
      expect(rb.percent).toBeLessThan(other.exam.passPercent);
      expect(rb.passed).toBe(false);
      expect(rb.grade).toBe("F");
      const ad = (await (await myAdmission(other.client, other.admission.id)).json()) as AdmissionDetailDto;
      expect(ad.status).toBe("APPROVED");
    } finally {
      await other.ctx.dispose();
    }
  });

  test("answers saved earlier count; the submit body overrides them; unanswered score 0", async ({ examStudent }) => {
    const { client, exam } = examStudent;
    const a = await startOk(client, exam.examId);
    test.skip(a.questions.length < 3, "needs at least 3 questions");
    const right = await answersWithCorrect(a, a.questions.length);
    const wrong = await answersWithCorrect(a, 0);
    // q1 right (saved), q2 right (saved) then wrong (submit body), q3 right (submit body), rest unanswered.
    await saveOk(client, a.id, [right[0], right[1]]);
    const r = expectFinishedAttempt(await submitOk(client, a.id, [wrong[1], right[2]]));
    expect(r.score).toBe(2);
    expect(r.total).toBe(a.questions.length);
  });

  test("admin reset of a PASSED attempt → admission back to APPROVED; the student can sit again", async ({ examStudent, admin }) => {
    const { client, exam, admission } = examStudent;
    const a = await startOk(client, exam.examId);
    await submitOk(client, a.id, await answersWithCorrect(a, a.questions.length));
    const res = await resetAttempt(admin, a.id);
    // 409 is allowed only if a certificate already exists (Phase 5 creates them from passed attempts).
    if (res.status() === 409) test.skip(true, "a certificate exists for this attempt (reset refused by contract)");
    expect(res.status(), await res.text()).toBe(200);
    const ad = (await (await myAdmission(client, admission.id)).json()) as AdmissionDetailDto;
    expect(ad.status).toBe("APPROVED");
    expect(ad.attempt).toBeUndefined();
    const dash = (await (await client.dashboard()).json()) as DashboardDto;
    expect(dash.counts).toMatchObject({ activeCourses: 1, completedCourses: 0 });
    const again = await startOk(client, exam.examId, 201);
    expect(again.id).not.toBe(a.id);
  });
});

/* ============================================================== admin reset */

test.describe("Exams API: admin reset @phase4 @api", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  test("admin reset → 200 {ok:true}; old attempt 404; exam AVAILABLE; start again → 201 new attempt; detail.attempt follows", async ({
    examStudent,
    admin,
  }) => {
    const { client, exam, admission } = examStudent;
    const a = await startOk(client, exam.examId);
    await submitOk(client, a.id);
    const detail = (await (await admin.request.get(admin.url(`/admin/admissions/${admission.id}`))).json()) as AdmissionDetailDto;
    expect(detail.attempt, "admin detail shows the attempt").toMatchObject({ id: a.id, status: "SUBMITTED", score: 0, total: a.questions.length });
    expectNoAnswerKey(detail, "admin admission detail");

    const res = await resetAttempt(admin, a.id);
    expect(res.status(), await res.text()).toBe(200);
    expect(await res.json()).toEqual({ ok: true });

    await expectError(await getAttempt(client, a.id), 404, "NOT_FOUND");
    const [listed] = await myExams(client);
    expect(listed.state).toBe("AVAILABLE");
    expect(listed.attemptId).toBeUndefined();
    expect(await results(client), "the reset result is gone").toEqual([]);

    const again = await startOk(client, exam.examId, 201);
    expectInProgressAttempt(again, await examFor(client, admission.id));
    expect(again.id).not.toBe(a.id);
    const after = (await (await admin.request.get(admin.url(`/admin/admissions/${admission.id}`))).json()) as AdmissionDetailDto;
    expect(after.attempt?.id).toBe(again.id);
    expect(after.attempt?.status).toBe("IN_PROGRESS");
  });

  test("student calling reset → 403 (own attempt too); unknown id → 404; admin without CSRF → 403", async ({ examStudent, admin }) => {
    const { client, exam } = examStudent;
    const a = await startOk(client, exam.examId);
    await expectError(await resetAttempt(client, a.id), 403, "FORBIDDEN");
    expect((await attemptOk(client, a.id)).status, "still there").toBe("IN_PROGRESS");
    await expectError(await resetAttempt(admin, UNKNOWN_ID), 404, "NOT_FOUND");
    await expectError(await resetAttempt(admin, a.id, { csrf: false }), 403, "CSRF_FAILED");
    expect((await attemptOk(client, a.id)).id).toBe(a.id);
  });
});

/* ============================================================== shape of every list */

test.describe("Exams API: list shapes @phase4 @api", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  test("GET /me/exams and /me/results never carry answer keys, through every state", async ({ examStudent }) => {
    const { client, exam } = examStudent;
    const check = async () => {
      for (const res of [await listExams(client), await listResults(client)]) {
        expect(res.status()).toBe(200);
        expectNoAnswerKey(await res.json(), res.url());
      }
    };
    await check();
    const a = await startOk(client, exam.examId);
    await check();
    await submitOk(client, a.id);
    await check();
    const r: ResultDto = (await results(client))[0];
    expect(r.passPercent).toBe(exam.passPercent);
  });
});
