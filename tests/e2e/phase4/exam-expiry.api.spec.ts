import { EXAM_RULES, type AdmissionDetailDto, type AttemptDto } from "@vc/shared";
import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, WRITES_SKIP_REASON } from "../support/env";
import { expectError, myAdmission } from "../support/phase3";
import {
  QA_SHORT_EXAMS,
  SHORT_EXAMS_SKIP_REASON,
  answersWithCorrect,
  attemptOk,
  expect,
  expectExamSummary,
  expectFinishedAttempt,
  myExams,
  resultKey,
  saveAnswers,
  saveOk,
  serverOffset,
  startExam,
  submit,
  test,
  waitForServerTime,
  type Answer,
  type ExamStudent,
} from "../support/phase4";
import { QA_DB_ENABLED } from "../support/qa-db";

/**
 * Phase 4 deadline tests (server timer, lazy expiry, grace period). Desktop only (*.api.spec.ts).
 *
 * A real exam lasts EXAM_RULES.durationMinutes (15 min): far too long to wait for in a test. These tests therefore
 * run ONLY with QA_SHORT_EXAMS=1 and this PRECONDITION, done by the PM on the LOCAL test DB (never Neon, never the
 * DB in apps/api/.env):
 *     UPDATE exams SET duration_min = 1;          -- restore afterwards: UPDATE exams SET duration_min = 15;
 * Each test then waits about 1 min + EXAM_RULES.graceSeconds. Run them on their own:
 *     QA_SHORT_EXAMS=1 ALLOW_WRITES=1 … npx playwright test --grep @short-exams
 * With QA_DB_URL also set (support/qa-db.ts) the tests check the exact score of the saved answers; without it they
 * check that the result is consistent (score 0 for unanswered).
 *
 * Timing is measured on the SERVER clock (serverNow in every attempt/save response), never on this machine's clock.
 */

const GRACE_MS = EXAM_RULES.graceSeconds * 1000;

async function startShort(s: ExamStudent): Promise<{ a: AttemptDto; offset: number }> {
  const res = await startExam(s.client, s.exam.examId);
  const received = Date.now();
  const text = await res.text();
  expect(res.status(), text).toBe(201);
  const a = JSON.parse(text) as AttemptDto;
  if (a.durationMin !== 1) {
    throw new Error(`QA_SHORT_EXAMS=1 but the exam lasts ${a.durationMin} min: set exams.duration_min = 1 on the LOCAL test DB first (TEST_PLAN §15)`);
  }
  return { a, offset: serverOffset(a.serverNow, received) };
}

/** k correct answers when the LOCAL DB helper is on, else index 0 for the first k (score unknown). */
async function someAnswers(a: AttemptDto, k: number): Promise<Answer[]> {
  if (QA_DB_ENABLED) return (await answersWithCorrect(a, k)).slice(0, k);
  return a.questions.slice(0, k).map((q) => ({ questionId: q.id, selectedIndex: 0 }));
}

test.describe("Exam deadline (QA_SHORT_EXAMS, 1-minute exams on the LOCAL DB) @phase4 @api @short-exams", () => {
  test.skip(!QA_SHORT_EXAMS, SHORT_EXAMS_SKIP_REASON);
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);
  test.describe.configure({ timeout: 180_000 });

  test("after deadline + grace: PUT → 409; GET → EXPIRED with the saved answers marked; late submit body ignored; start → 409", async ({
    examStudent: s,
  }) => {
    const { a, offset } = await startShort(s);
    const k = Math.min(2, a.questions.length);
    const saved = await someAnswers(a, k);
    await saveOk(s.client, a.id, saved);

    await waitForServerTime(offset, Date.parse(a.deadlineAt) + GRACE_MS, 2_000);
    await expectError(await saveAnswers(s.client, a.id, { answers: [{ questionId: a.questions[0].id, selectedIndex: 1 }] }), 409, "CONFLICT");

    const read = await attemptOk(s.client, a.id);
    const r = expectFinishedAttempt(read, "EXPIRED");
    expect(Math.abs(Date.parse(r.submittedAt) - Date.parse(a.deadlineAt)), "EXPIRED: submittedAt is the deadline").toBeLessThanOrEqual(1_000);
    expect(r.total).toBe(a.questions.length);
    if (QA_DB_ENABLED) expect(r.score, "saved answers were marked").toBe(k);

    // A late submit returns the same result; its (all-correct) answers are not applied.
    const late = QA_DB_ENABLED ? await answersWithCorrect(a, a.questions.length) : a.questions.map((q) => ({ questionId: q.id, selectedIndex: 0 }));
    const res = await submit(s.client, a.id, { answers: late });
    expect(res.status(), await res.text()).toBe(200);
    expect(resultKey(expectFinishedAttempt((await res.json()) as AttemptDto, "EXPIRED"))).toEqual(resultKey(r));
    await expectError(await startExam(s.client, s.exam.examId), 409, "CONFLICT");
  });

  test("lazy expiry on GET /me/exams: FINISHED with an EXPIRED result; admission follows the pass mark", async ({ examStudent: s }) => {
    const { a, offset } = await startShort(s);
    const all = a.questions.length;
    await saveOk(s.client, a.id, await someAnswers(a, all));
    await waitForServerTime(offset, Date.parse(a.deadlineAt) + GRACE_MS, 2_000);

    // The list is read first: it must grade the overdue attempt itself.
    const [e] = await myExams(s.client);
    expectExamSummary(e);
    expect(e.state).toBe("FINISHED");
    expect(e.attemptId).toBe(a.id);
    expect(e.result?.status).toBe("EXPIRED");
    const r = expectFinishedAttempt(await attemptOk(s.client, a.id), "EXPIRED");
    expect(resultKey(r)).toEqual(resultKey(e.result!));
    const ad = (await (await myAdmission(s.client, s.admission.id)).json()) as AdmissionDetailDto;
    expect(ad.status).toBe(r.passed ? "COMPLETED" : "APPROVED");
    if (QA_DB_ENABLED) {
      expect(r.score).toBe(all);
      expect(r.passed).toBe(true);
    }
  });

  test("within the grace period: PUT and submit are still accepted and their answers count", async ({ examStudent: s }) => {
    const { a, offset } = await startShort(s);
    // Just past the deadline, well inside the grace window.
    await waitForServerTime(offset, Date.parse(a.deadlineAt), Math.min(3_000, GRACE_MS / 3));
    const first = await someAnswers(a, 1);
    const put = await saveAnswers(s.client, a.id, { answers: first });
    expect(put.status(), `PUT within grace: ${await put.text()}`).toBe(200);
    const rest = QA_DB_ENABLED ? (await answersWithCorrect(a, a.questions.length)).slice(1) : [];
    const res = await submit(s.client, a.id, { answers: rest });
    expect(res.status(), `submit within grace: ${await res.text()}`).toBe(200);
    const r = expectFinishedAttempt((await res.json()) as AttemptDto, "SUBMITTED");
    if (QA_DB_ENABLED) expect(r.score, "answers sent within the grace period were marked").toBe(a.questions.length);
  });
});
