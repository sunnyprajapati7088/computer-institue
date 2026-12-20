/**
 * Phase 4 (exams & results) helpers: an exam API client on top of the Phase 2 AuthClient (CSRF on every write,
 * PUT included), `approvedStudent()` (apply + admin approve), DTO / grading assertions, an answer-key leak
 * scanner run on every response the helpers see, a server-clock helper, a stateful page.route() mock of the
 * exam endpoints for read-only UI tests, and UI locators for the exam pages.
 *
 * Contract: packages/shared/src/api.ts (block "Phase 4: exams & results": ExamSummaryDto, AttemptDto,
 * ExamQuestionDto, ResultDto, SaveAnswersResultDto, AttemptSummaryDto), schemas/portal.ts (saveAnswersSchema),
 * enums.ts (EXAM_RULES, GRADE_BANDS, gradeFor). PROJECT_PLAN §1.2 (online exam), §3.5 (exam flow), §5 row 4.
 *
 * Every helper that POSTs/PUTs must only run with ALLOW_WRITES=1; approving needs the QA admin (HAS_ADMIN).
 *
 * ENV FLAGS (Phase 4):
 *  - QA_SHORT_EXAMS=1  run the deadline tests (save after deadline, lazy expiry, grace). PRECONDITION: the PM has
 *                      set `exams.duration_min = 1` on the LOCAL test DB (never Neon). Skipped otherwise.
 *  - QA_DB_URL         LOCAL test DB URL, read-only, used by support/qa-db.ts to learn correct answers for the
 *                      pass-path tests. Skipped unless ALLOW_WRITES=1 and the host is localhost.
 *  - QA_EXAM_COURSE    optional comma-separated course slugs to use for exams (default: a random seeded course).
 *                      Every course used must have >= 1 active question in the LOCAL test DB (precondition,
 *                      TEST_PLAN §15). A few tests need 2 different courses.
 *
 * UI ASSUMPTIONS (the PM must align these with apps/web; all are tolerant on purpose):
 *  - Routes: /dashboard/exams (list), /dashboard/results (results), runner + result view at
 *    /dashboard/exams/<attemptId> (RUNNER_PATH; one constant to change if the route differs). A finished attempt
 *    opened at the runner route shows its result.
 *  - The portal fetches through the same-origin /api/v1 proxy from the browser (mocks rely on it).
 *  - Exam list: one card/row (li, article, tr, [role=row], section) per exam containing the course name; an AVAILABLE
 *    exam has a button or link named /^(start|begin|take)/i; IN_PROGRESS one named /^(continue|resume)/i; FINISHED
 *    shows the grade + percent and no Start; UNAVAILABLE shows /not available|no questions|coming soon|not ready/i.
 *    No exams → text matching NO_EXAMS_TEXT and a link to /dashboard/admission.
 *  - Start opens a dialog (role dialog/alertdialog) stating the rules: duration in minutes, number of questions and
 *    the pass mark in %; confirm button /^(start|begin|yes|confirm|i('| a)?m ready)/i, cancel /^(cancel|no|not now|close)/i.
 *  - Runner: a countdown element with role="timer" showing mm:ss (or h:mm:ss), computed from deadlineAt - serverNow
 *    (never from the client clock alone). One question at a time inside a role="radiogroup" (fieldset/legend is
 *    fine) whose options are native radios / role="radio" named by the option text. Buttons /^next/i and
 *    /^(prev|previous|back)/i. A question palette: a navigation landmark named /question/i with one button/link per
 *    question named by its number ("3" or "Question 3 …"). A visible save status containing the word "saved"
 *    after an autosave. A Submit button /^submit/i opens a confirm dialog that states the number of unanswered
 *    questions; its confirm button /^(submit|yes|confirm)/i. While IN_PROGRESS a beforeunload handler cancels the
 *    event (warning before leaving); none once finished.
 *  - Timer at 0: the runner submits by itself exactly once (POST /submit) and shows the result.
 *  - 409 on submit: the runner re-reads GET /me/attempts/:id and shows that result.
 *  - Result view / results page: score and total ("7 / 20" or "7 out of 20"), percent, grade, and PASS/FAIL words
 *    (/pass(ed)?/i, /fail(ed)?|not passed/i). Never any correct answer. Results page empty → NO_RESULTS_TEXT.
 *  - Admin: /admin/admissions/<id> shows an "attempt" card from AdmissionDetailDto.attempt (status, score/total,
 *    percent, grade) and a Reset button /^reset/i opening a dialog with confirm /^(reset|yes|confirm)/i.
 */
import {
  expect,
  type APIRequestContext,
  type APIResponse,
  type Locator,
  type Page,
  type PlaywrightWorkerArgs,
  type Route,
} from "@playwright/test";
import {
  EXAM_RULES,
  gradeFor,
  saveAnswersSchema,
  type AdmissionDto,
  type AttemptDto,
  type AttemptStatus,
  type AttemptSummaryDto,
  type ExamQuestionDto,
  type ExamSummaryDto,
  type ResultDto,
  type SaveAnswersInput,
  type SaveAnswersResultDto,
} from "@vc/shared";
import { API_PREFIX } from "./env";
import { AuthClient, main } from "./phase2";
import {
  COURSE_SLUGS,
  applyOk,
  approveOk,
  courseBySlug,
  newApiStudent,
  pickCourse,
  test as phase3Test,
  type ApiStudent,
} from "./phase3";
import { QA_DB_ENABLED, correctAnswers } from "./qa-db";

type Playwright = PlaywrightWorkerArgs["playwright"];

/* ---------------------------------------------------------------- env + routes */

/** Deadline tests: needs `exams.duration_min = 1` on the LOCAL test DB (TEST_PLAN §15). */
export const QA_SHORT_EXAMS = process.env.QA_SHORT_EXAMS === "1";
export const SHORT_EXAMS_SKIP_REASON =
  "deadline tests wait for a real deadline: set QA_SHORT_EXAMS=1 AFTER the PM has set exams.duration_min = 1 on the LOCAL test DB (TEST_PLAN §15)";
/** Optional comma-separated course slugs that have questions in the LOCAL DB (default: any seeded course). */
export const QA_EXAM_COURSES = (process.env.QA_EXAM_COURSE ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

export const EXAMS_PATH = "/dashboard/exams";
export const RESULTS_PATH = "/dashboard/results";
/** Runner + result view of one attempt (UI assumption, see header). */
export const runnerPath = (attemptId: string): string => `${EXAMS_PATH}/attempt/${encodeURIComponent(attemptId)}`;
export const RUNNER_PATH_RE = /^\/dashboard\/exams\/attempt\/[^/]+\/?$/;

/** A course for an exam test: one of QA_EXAM_COURSE (comma list) or a random seeded course, never one in `exclude`. */
export function examCourse(exclude: string[] = []): string {
  if (!QA_EXAM_COURSES.length) return pickCourse(exclude);
  const pool = QA_EXAM_COURSES.filter((s) => !exclude.includes(s));
  if (!pool.length) {
    throw new Error(`this test needs ${exclude.length + 1} different courses with questions: list them in QA_EXAM_COURSE (comma-separated)`);
  }
  return pool[Math.floor(Math.random() * pool.length)];
}

/* ---------------------------------------------------------------- answer-key leak scanner */

/** Keys that would carry the answer key. Matched on every key of every JSON body the helpers read. */
export const ANSWER_KEY_RE =
  /^(correct|correct_?(index|answer|option|choice)|is_?correct|answer|answer_?(key|index|id)|right_?(answer|index|option)|solution|explanation)$/i;
/** The only keys an ExamQuestionDto may have. */
export const QUESTION_KEYS = ["id", "position", "text", "textHi", "options", "selectedIndex"];

/** Fails if any key in `value` looks like an answer key, or a question carries extra keys / non-string options. */
export function expectNoAnswerKey(value: unknown, where: string): void {
  const problems: string[] = [];
  const walk = (v: unknown, path: string, parentKey: string) => {
    if (Array.isArray(v)) {
      v.forEach((x, i) => walk(x, `${path}[${i}]`, parentKey));
      return;
    }
    if (!v || typeof v !== "object") return;
    const obj = v as Record<string, unknown>;
    if (parentKey === "questions") {
      const extra = Object.keys(obj).filter((k) => !QUESTION_KEYS.includes(k));
      if (extra.length) problems.push(`${path} has extra keys ${extra.join(", ")}`);
      if (Array.isArray(obj.options) && obj.options.some((o) => typeof o !== "string")) problems.push(`${path}.options are not plain strings`);
    }
    for (const [k, x] of Object.entries(obj)) {
      if (ANSWER_KEY_RE.test(k)) problems.push(`${path}.${k}`);
      walk(x, `${path}.${k}`, k);
    }
  };
  walk(value, "$", "");
  expect(problems, `${where}: answer key leaked: ${problems.join("; ")}`).toEqual([]);
}

/** Scan a response body if it is JSON. Returns the text (APIResponse caches the body, so callers can read it again). */
export async function scanResponse(res: APIResponse, where: string): Promise<string> {
  const text = await res.text();
  if ((res.headers()["content-type"] ?? "").includes("json") && text) {
    expectNoAnswerKey(JSON.parse(text), where);
  }
  return text;
}

/* ---------------------------------------------------------------- exam API client */

const enc = encodeURIComponent;

/** POST/PUT with CSRF (unless csrf: false). `data: undefined` sends no body at all. */
export async function examWrite(
  client: AuthClient,
  method: "POST" | "PUT",
  path: string,
  opts: { data?: unknown; csrf?: boolean; noBody?: boolean } = {},
): Promise<APIResponse> {
  const headers = opts.csrf === false ? {} : await client.csrfHeaders();
  const res = await client.request.fetch(client.url(path), {
    method,
    headers,
    ...(opts.noBody ? {} : { data: opts.data ?? {} }),
  });
  await scanResponse(res, `${method} ${path}`);
  return res;
}

async function examGet(client: AuthClient, path: string): Promise<APIResponse> {
  const res = await client.request.get(client.url(path));
  await scanResponse(res, `GET ${path}`);
  return res;
}

export const listExams = (c: AuthClient): Promise<APIResponse> => examGet(c, "/me/exams");
export const getAttempt = (c: AuthClient, id: string): Promise<APIResponse> => examGet(c, `/me/attempts/${enc(id)}`);
export const listResults = (c: AuthClient): Promise<APIResponse> => examGet(c, "/me/results");

export const startExam = (c: AuthClient, examId: string, opts: { csrf?: boolean } = {}): Promise<APIResponse> =>
  examWrite(c, "POST", `/me/exams/${enc(examId)}/attempts`, { csrf: opts.csrf });

export const saveAnswers = (
  c: AuthClient,
  attemptId: string,
  body: SaveAnswersInput | Record<string, unknown>,
  opts: { csrf?: boolean } = {},
): Promise<APIResponse> => examWrite(c, "PUT", `/me/attempts/${enc(attemptId)}/answers`, { data: body, csrf: opts.csrf });

/** POST submit. Default body `{answers: []}` (valid, "no new answers"); `noBody: true` sends none (it is optional). */
export const submit = (
  c: AuthClient,
  attemptId: string,
  body: SaveAnswersInput | Record<string, unknown> = { answers: [] },
  opts: { csrf?: boolean; noBody?: boolean } = {},
): Promise<APIResponse> => examWrite(c, "POST", `/me/attempts/${enc(attemptId)}/submit`, { data: body, ...opts });

/** Admin: POST /admin/attempts/:id/reset. */
export const resetAttempt = (admin: AuthClient, attemptId: string, opts: { csrf?: boolean } = {}): Promise<APIResponse> =>
  examWrite(admin, "POST", `/admin/attempts/${enc(attemptId)}/reset`, { csrf: opts.csrf });

async function okJson<T>(res: APIResponse, status: number | number[], what: string): Promise<T> {
  const text = await res.text();
  const allowed = Array.isArray(status) ? status : [status];
  expect(allowed, `${what} → ${res.status()} ${text}`).toContain(res.status());
  return JSON.parse(text) as T;
}

export const myExams = async (c: AuthClient): Promise<ExamSummaryDto[]> => okJson<ExamSummaryDto[]>(await listExams(c), 200, "GET /me/exams");
export const results = async (c: AuthClient): Promise<ResultDto[]> => okJson<ResultDto[]>(await listResults(c), 200, "GET /me/results");
export const attemptOk = async (c: AuthClient, id: string): Promise<AttemptDto> => okJson<AttemptDto>(await getAttempt(c, id), 200, "GET /me/attempts/:id");
/** Start and expect 201 (new) unless `status` says otherwise. */
export const startOk = async (c: AuthClient, examId: string, status: number | number[] = 201): Promise<AttemptDto> =>
  okJson<AttemptDto>(await startExam(c, examId), status, "POST /me/exams/:examId/attempts");
export const saveOk = async (c: AuthClient, id: string, answers: SaveAnswersInput["answers"]): Promise<SaveAnswersResultDto> =>
  okJson<SaveAnswersResultDto>(await saveAnswers(c, id, { answers }), 200, "PUT /me/attempts/:id/answers");
export const submitOk = async (c: AuthClient, id: string, answers: SaveAnswersInput["answers"] = []): Promise<AttemptDto> =>
  okJson<AttemptDto>(await submit(c, id, { answers }), 200, "POST /me/attempts/:id/submit");

/* ---------------------------------------------------------------- approved students */

export interface ExamStudent extends ApiStudent {
  admission: AdmissionDto;
  exam: ExamSummaryDto;
}

export const PRECONDITION_QUESTIONS = (slug: string) =>
  `exam for "${slug}" is UNAVAILABLE: the LOCAL test DB needs active questions for this course (seed them or set ` +
  `QA_EXAM_COURSE to a course that has them, TEST_PLAN §15)`;

/** The student's exam for this admission (throws with the precondition message if it is UNAVAILABLE). */
export async function examFor(client: AuthClient, admissionId: string, courseSlug = "?"): Promise<ExamSummaryDto> {
  const list = await myExams(client);
  const e = list.find((x) => x.admissionId === admissionId);
  if (!e) throw new Error(`GET /me/exams does not list the APPROVED admission ${admissionId}: ${JSON.stringify(list).slice(0, 400)}`);
  if (e.state === "UNAVAILABLE") throw new Error(PRECONDITION_QUESTIONS(courseSlug));
  return e;
}

/** Apply for `courseSlug` as `client`, approve as `admin`, return the admission and its exam. */
export async function approveForExam(
  client: AuthClient,
  admin: AuthClient,
  courseSlug = examCourse(),
): Promise<{ admission: AdmissionDto; exam: ExamSummaryDto }> {
  const applied = await applyOk(client, { courseSlug });
  const admission = await approveOk(admin, applied.id);
  expect(admission.status).toBe("APPROVED");
  return { admission, exam: await examFor(client, admission.id, courseSlug) };
}

/** A fresh verified student on its own API_URL context with an APPROVED admission. Dispose `ctx` after. */
export async function approvedStudent(
  playwright: Playwright,
  mailRequest: APIRequestContext,
  admin: AuthClient,
  opts: { courseSlug?: string; tag?: string } = {},
): Promise<ExamStudent> {
  const s = await newApiStudent(playwright, mailRequest, opts.tag ?? "exam");
  const { admission, exam } = await approveForExam(s.client, admin, opts.courseSlug ?? examCourse());
  return { ...s, admission, exam };
}

/**
 * Phase 3 fixtures + `examStudent`: a verified student (own API_URL context) with an APPROVED admission and its
 * AVAILABLE exam. Needs ALLOW_WRITES and HAS_ADMIN (gate the describe).
 */
export const test = phase3Test.extend<{ examStudent: ExamStudent }>({
  examStudent: async ({ playwright, request, admin }, use) => {
    const s = await approvedStudent(playwright, request, admin);
    await use(s);
    await s.ctx.dispose();
  },
});
export { expect };

/* ---------------------------------------------------------------- answers */

export type Answer = SaveAnswersInput["answers"][number];
export const nullAnswers = (a: AttemptDto): Answer[] => a.questions.map((q) => ({ questionId: q.id, selectedIndex: null }));

/**
 * Answers with exactly `nCorrect` right (the first nCorrect questions) and the rest wrong, using the LOCAL DB
 * (support/qa-db.ts). Only call when QA_DB_ENABLED.
 */
export async function answersWithCorrect(a: AttemptDto, nCorrect: number): Promise<Answer[]> {
  if (!QA_DB_ENABLED) throw new Error("answersWithCorrect needs the local DB helper (QA_DB_URL)");
  const key = await correctAnswers(a.questions.map((q) => q.id));
  return a.questions.map((q, i) => {
    const right = key.get(q.id)!;
    return { questionId: q.id, selectedIndex: i < nCorrect ? right : (right + 1) % Math.max(2, q.options.length) };
  });
}

/** Correct answers needed to reach `passPercent` with `total` questions (smallest k with k/total*100 >= pass). */
export const passThreshold = (total: number, passPercent: number): number => Math.ceil((total * passPercent) / 100 - 1e-9);

/* ---------------------------------------------------------------- DTO assertions */

export const isIso = (s: unknown): boolean => typeof s === "string" && !Number.isNaN(Date.parse(s));

export function expectExamSummary(e: ExamSummaryDto): void {
  for (const k of ["examId", "admissionId", "admissionNo", "courseSlug", "courseName"] as const) {
    expect(typeof e[k], k).toBe("string");
    expect(e[k].length, k).toBeGreaterThan(0);
  }
  expect(e.durationMin).toBeGreaterThan(0);
  expect(Number.isInteger(e.questionCount)).toBe(true);
  expect(e.passPercent).toBeGreaterThan(0);
  expect(e.passPercent).toBeLessThanOrEqual(100);
  expect(["AVAILABLE", "IN_PROGRESS", "FINISHED", "UNAVAILABLE"]).toContain(e.state);
  if (e.state === "IN_PROGRESS") {
    expect(typeof e.attemptId).toBe("string");
    expect(isIso(e.deadlineAt), "deadlineAt").toBe(true);
  }
  if (e.state === "FINISHED") {
    expect(typeof e.attemptId).toBe("string");
    expect(e.result, "FINISHED has a result").toBeTruthy();
    expectResultConsistent(e.result!);
  }
  if (e.state === "AVAILABLE") expect(e.attemptId, "AVAILABLE has no attempt").toBeUndefined();
}

/** IN_PROGRESS attempt as returned by start / GET. */
export function expectInProgressAttempt(a: AttemptDto, exam?: ExamSummaryDto): void {
  expectNoAnswerKey(a, "AttemptDto");
  expect(typeof a.id).toBe("string");
  expect(a.id, "attempt ids must not be sequential integers").not.toMatch(/^\d+$/);
  expect(a.status).toBe("IN_PROGRESS");
  expect(a.result).toBeUndefined();
  for (const k of ["startedAt", "deadlineAt", "serverNow"] as const) expect(isIso(a[k]), k).toBe(true);
  const started = Date.parse(a.startedAt);
  const deadline = Date.parse(a.deadlineAt);
  const now = Date.parse(a.serverNow);
  expect(Math.abs(deadline - started - a.durationMin * 60_000), "deadline = startedAt + durationMin").toBeLessThanOrEqual(2_000);
  expect(now, "serverNow >= startedAt").toBeGreaterThanOrEqual(started - 1_000);
  expect(now, "serverNow < deadline").toBeLessThan(deadline);
  expect(a.questions.length).toBeGreaterThan(0);
  expect(a.questions.map((q) => q.position), "positions 1..N in order").toEqual(a.questions.map((_, i) => i + 1));
  expect(new Set(a.questions.map((q) => q.id)).size, "unique question ids").toBe(a.questions.length);
  for (const q of a.questions) {
    expect(typeof q.text).toBe("string");
    expect(q.text.length).toBeGreaterThan(0);
    expect(q.options.length, "options").toBeGreaterThanOrEqual(2);
    expect(q.options.length).toBeLessThanOrEqual(4); // saveAnswersSchema allows selectedIndex 0..3
  }
  if (exam) {
    expect(a.examId).toBe(exam.examId);
    expect(a.courseName).toBe(exam.courseName);
    expect(a.durationMin).toBe(exam.durationMin);
    expect(a.questions.length, "questions = ExamSummaryDto.questionCount (min of setting and bank)").toBe(exam.questionCount);
  }
}

/** percent = score/total*100 (≤ 2 decimals), grade = gradeFor(percent), passed = percent ≥ passPercent. */
export function expectResultConsistent(r: ResultDto): void {
  expectNoAnswerKey(r, "ResultDto");
  expect(Number.isInteger(r.score)).toBe(true);
  expect(Number.isInteger(r.total)).toBe(true);
  expect(r.score).toBeGreaterThanOrEqual(0);
  expect(r.score).toBeLessThanOrEqual(r.total);
  const expected = r.total ? (r.score / r.total) * 100 : 0;
  expect(Math.abs(r.percent - expected), `percent ${r.percent} vs ${expected}`).toBeLessThanOrEqual(0.005 + 1e-9);
  expect(Math.round(r.percent * 100) / 100, "percent has at most 2 decimals").toBe(r.percent);
  expect(r.grade).toBe(gradeFor(r.percent));
  expect(r.passed).toBe(r.percent >= r.passPercent);
  expect(["SUBMITTED", "EXPIRED"]).toContain(r.status);
  expect(isIso(r.submittedAt), "submittedAt").toBe(true);
  expect(typeof r.courseName).toBe("string");
  expect(typeof r.courseSlug).toBe("string");
}

/** A finished attempt (after submit / lazy expiry): no questions, a consistent result for this attempt. */
export function expectFinishedAttempt(a: AttemptDto, status: Exclude<AttemptStatus, "IN_PROGRESS"> = "SUBMITTED"): ResultDto {
  expectNoAnswerKey(a, "AttemptDto (finished)");
  expect(a.status).toBe(status);
  expect(a.questions, "finished attempts carry no questions").toEqual([]);
  expect(a.result, "finished attempts carry the result").toBeTruthy();
  const r = a.result!;
  expect(r.attemptId).toBe(a.id);
  expect(r.status).toBe(status);
  expectResultConsistent(r);
  return r;
}

/** The fields that must never change once marked. */
export const resultKey = (r: ResultDto) => ({
  attemptId: r.attemptId,
  score: r.score,
  total: r.total,
  percent: r.percent,
  grade: r.grade,
  passed: r.passed,
  status: r.status,
  submittedAt: r.submittedAt,
});

/* ---------------------------------------------------------------- server clock */

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, Math.max(0, ms)));

/** Offset (server - local) from a response carrying serverNow, measured when it arrived. */
export const serverOffset = (serverNow: string, receivedAtLocal = Date.now()): number => Date.parse(serverNow) - receivedAtLocal;

/** Sleep until the SERVER clock reaches `serverMs` (+ margin). */
export async function waitForServerTime(offsetMs: number, serverMs: number, marginMs = 0): Promise<void> {
  await sleep(serverMs + marginMs - (Date.now() + offsetMs));
}

/* ---------------------------------------------------------------- mock data (UI tests) */

export const MOCK_EXAM_ID = "qa-mock-exam-0001";
export const MOCK_ATTEMPT_ID = "qa-mock-attempt-0001";

export const mockQuestions = (n = 5): ExamQuestionDto[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `qa-mock-q-${i + 1}`,
    position: i + 1,
    text: `QA question ${i + 1}: which of these is an input device?`,
    textHi: `क्यूए प्रश्न ${i + 1}`,
    options: [`Keyboard ${i + 1}`, `Monitor ${i + 1}`, `Printer ${i + 1}`, `Speaker ${i + 1}`],
    selectedIndex: null,
  }));

/** The mock grades "first option is right" (never sent to the page). */
export function mockResult(attempt: Pick<AttemptDto, "id" | "courseName">, answers: (number | null)[], over: Partial<ResultDto> = {}): ResultDto {
  const total = answers.length;
  const score = answers.filter((x) => x === 0).length;
  const percent = total ? Math.round((score / total) * 10000) / 100 : 0;
  const slug = COURSE_SLUGS.find((s) => courseBySlug(s).name === attempt.courseName) ?? COURSE_SLUGS[0];
  return {
    attemptId: attempt.id,
    courseSlug: slug,
    courseName: attempt.courseName,
    score,
    total,
    percent,
    grade: gradeFor(percent),
    passed: percent >= EXAM_RULES.passPercent,
    passPercent: EXAM_RULES.passPercent,
    status: "SUBMITTED",
    submittedAt: new Date().toISOString(),
    ...over,
  };
}

export function mockExamSummary(state: ExamSummaryDto["state"], over: Partial<ExamSummaryDto> = {}): ExamSummaryDto {
  const c = courseBySlug(over.courseSlug ?? COURSE_SLUGS[0]);
  return {
    examId: MOCK_EXAM_ID,
    admissionId: "qa-mock-admission-0001",
    admissionNo: "VCS/ADM/2026/9999",
    courseSlug: c.slug,
    courseName: c.name,
    durationMin: EXAM_RULES.durationMinutes,
    questionCount: 5,
    passPercent: EXAM_RULES.passPercent,
    state,
    ...over,
  };
}

export interface ExamMockOptions {
  /** Exams for GET /me/exams. Default: one AVAILABLE exam for the attempt's course. */
  exams?: ExamSummaryDto[];
  /** Questions of the attempt (default 5). Pre-set `selectedIndex` to simulate saved answers. */
  questions?: ExamQuestionDto[];
  /** Server clock = client real clock + this offset (ms). Default 0. */
  serverOffsetMs?: number;
  /** Seconds left (by the server clock) when the mock is created. Default 10 min. */
  remainingSec?: number;
  /** The attempt already exists (runner tests); else it is created by POST start. Default true. */
  started?: boolean;
  /** Attempt already finished with this result. */
  finished?: ResultDto;
  /** Earlier results for GET /me/results. */
  results?: ResultDto[];
  /** Status for POST /submit: 200 (default) or 409 (already finished: GET then returns the result). */
  submitStatus?: 200 | 409;
  /** Delay before answering POST /submit (ms), so a double click hits a pending request. */
  submitDelayMs?: number;
  courseSlug?: string;
}

export interface ExamMock {
  attempt: AttemptDto;
  starts: string[];
  saves: { body: SaveAnswersInput; at: number }[];
  submits: (SaveAnswersInput | null)[];
  resets: string[];
  result?: ResultDto;
  serverNow(): string;
}

const fulfill = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const parseBody = (raw: string | null): SaveAnswersInput | null => {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SaveAnswersInput;
  } catch {
    return null;
  }
};

/**
 * Stateful mock of the Phase 4 student endpoints (+ admin reset). Register AFTER blockApiWrites() and mockPortal()
 * (later routes win). Answers saved through PUT are kept, so a reload shows them. Never sends an answer key.
 */
export async function mockExams(page: Page, opts: ExamMockOptions = {}): Promise<ExamMock> {
  const offset = opts.serverOffsetMs ?? 0;
  const serverNow = () => new Date(Date.now() + offset).toISOString();
  const course = courseBySlug(opts.courseSlug ?? COURSE_SLUGS[0]);
  const questions = (opts.questions ?? mockQuestions()).map((q) => ({ ...q }));
  const startedAt = new Date(Date.now() + offset - (EXAM_RULES.durationMinutes * 60 - (opts.remainingSec ?? 600)) * 1000);
  const attempt: AttemptDto = {
    id: MOCK_ATTEMPT_ID,
    examId: MOCK_EXAM_ID,
    courseName: course.name,
    status: "IN_PROGRESS",
    startedAt: startedAt.toISOString(),
    deadlineAt: new Date(startedAt.getTime() + EXAM_RULES.durationMinutes * 60_000).toISOString(),
    serverNow: serverNow(),
    durationMin: EXAM_RULES.durationMinutes,
    questions,
  };
  const state: ExamMock = { attempt, starts: [], saves: [], submits: [], resets: [], serverNow };
  let started = opts.started ?? true;
  const exams = opts.exams ?? [mockExamSummary("AVAILABLE", { courseSlug: course.slug, questionCount: questions.length })];
  const finish = (r: ResultDto) => {
    state.result = r;
    attempt.status = r.status;
    attempt.result = r;
  };
  if (opts.finished) finish({ ...opts.finished, attemptId: attempt.id });

  const attemptBody = (): AttemptDto =>
    attempt.status === "IN_PROGRESS" ? { ...attempt, serverNow: serverNow() } : { ...attempt, questions: [], serverNow: serverNow() };
  const examsBody = (): ExamSummaryDto[] =>
    exams.map((e) => {
      if (e.examId !== attempt.examId || !started) return e;
      if (attempt.status === "IN_PROGRESS") return { ...e, state: "IN_PROGRESS", attemptId: attempt.id, deadlineAt: attempt.deadlineAt };
      return { ...e, state: "FINISHED", attemptId: attempt.id, result: state.result };
    });

  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) : url.pathname;
    const method = req.method();
    const notFound = { error: { code: "NOT_FOUND", message: "Attempt not found" } };
    const conflict = { error: { code: "CONFLICT", message: "This exam is already finished." } };

    if (method === "GET" && path === "/me/exams") return fulfill(route, 200, examsBody());
    if (method === "GET" && path === "/me/results") {
      return fulfill(route, 200, [...(state.result ? [state.result] : []), ...(opts.results ?? [])]);
    }
    let m = path.match(/^\/me\/exams\/([^/]+)\/attempts$/);
    if (m && method === "POST") {
      state.starts.push(decodeURIComponent(m[1]));
      if (attempt.status !== "IN_PROGRESS") return fulfill(route, 409, conflict);
      const fresh = !started;
      started = true;
      return fulfill(route, fresh ? 201 : 200, attemptBody());
    }
    m = path.match(/^\/me\/attempts\/([^/]+)(\/answers|\/submit)?$/);
    if (m) {
      if (decodeURIComponent(m[1]) !== attempt.id || !started) return fulfill(route, 404, notFound);
      const tail = m[2] ?? "";
      if (tail === "" && method === "GET") return fulfill(route, 200, attemptBody());
      if (tail === "/answers" && method === "PUT") {
        const body = parseBody(req.postData());
        if (body) state.saves.push({ body, at: Date.now() });
        if (attempt.status !== "IN_PROGRESS") return fulfill(route, 409, conflict);
        for (const a of body?.answers ?? []) {
          const q = questions.find((x) => x.id === a.questionId);
          if (q) q.selectedIndex = a.selectedIndex ?? null;
        }
        return fulfill(route, 200, { savedAt: serverNow(), serverNow: serverNow() } satisfies SaveAnswersResultDto);
      }
      if (tail === "/submit" && method === "POST") {
        const body = parseBody(req.postData());
        state.submits.push(body);
        if (opts.submitDelayMs) await new Promise((r) => setTimeout(r, opts.submitDelayMs));
        if (attempt.status === "IN_PROGRESS") {
          for (const a of body?.answers ?? []) {
            const q = questions.find((x) => x.id === a.questionId);
            if (q) q.selectedIndex = a.selectedIndex ?? null;
          }
          finish(mockResult(attempt, questions.map((q) => q.selectedIndex)));
          if (opts.submitStatus === 409) return fulfill(route, 409, conflict);
        }
        return fulfill(route, 200, attemptBody());
      }
      return route.fallback();
    }
    m = path.match(/^\/admin\/attempts\/([^/]+)\/reset$/);
    if (m && method === "POST") {
      state.resets.push(decodeURIComponent(m[1]));
      return fulfill(route, 200, { ok: true });
    }
    return route.fallback();
  });
  return state;
}

/** Summary for AdmissionDetailDto.attempt (admin card). */
export const toAttemptSummary = (a: Pick<AttemptDto, "id" | "status" | "startedAt" | "deadlineAt" | "questions">, r?: ResultDto): AttemptSummaryDto => ({
  id: a.id,
  status: r?.status ?? a.status,
  startedAt: a.startedAt,
  deadlineAt: a.deadlineAt,
  total: r?.total ?? a.questions.length,
  ...(r ? { score: r.score, percent: r.percent, grade: r.grade, passed: r.passed, submittedAt: r.submittedAt } : {}),
});

/** Every PUT/submit body the page sends must pass the shared schema. */
export const expectValidAnswersBody = (body: unknown): void => {
  const parsed = saveAnswersSchema.safeParse(body);
  expect(parsed.success, `body fails saveAnswersSchema: ${JSON.stringify(body)}`).toBe(true);
};

/* ---------------------------------------------------------------- UI locators */

export const EXAM_BUTTON = {
  start: /^(start|begin|take)/i,
  continue: /^(continue|resume)/i,
  confirmStart: /^(start|begin|yes|confirm|i('| a)?m ready)/i,
  cancel: /^(cancel|no|not now|close|go back)/i,
  next: /^next/i,
  prev: /^(prev|previous|back)/i,
  submit: /^submit/i,
  confirmSubmit: /^(submit|yes|confirm)/i,
  reset: /^reset/i,
  confirmReset: /^(reset|yes|confirm)/i,
} as const;

export const NO_EXAMS_TEXT = /no exams?|nothing to (take|show)|not (yet )?(available|approved)|approved admission/i;
export const NO_RESULTS_TEXT = /no results?|not taken|haven'?t taken|have not taken|no exams?/i;
export const UNAVAILABLE_TEXT = /not available|unavailable|no questions|coming soon|not ready/i;
export const PASS_TEXT = /\bpass(ed)?\b/i;
export const FAIL_TEXT = /\bfail(ed)?\b|not passed/i;
export const EXAM_NOT_FOUND_TEXT = /not found|does ?n[o']t exist|no (such )?(attempt|exam)|could not find|couldn't find/i;

/** The card/row in a list that names this course (innermost match). */
export const cardFor = (page: Page, text: string): Locator =>
  main(page).locator("li, article, tr, [role='row'], section").filter({ hasText: text }).last();

/** A visible control (button or link) by name inside `scope`. */
export const control = (scope: Locator, name: RegExp): Locator =>
  scope.getByRole("button", { name }).or(scope.getByRole("link", { name })).filter({ visible: true }).first();

export const examTimer = (page: Page): Locator => page.locator('[role="timer"]').filter({ visible: true }).first();

/** Seconds shown by a clock text "mm:ss" or "h:mm:ss" (the last such group in the text). */
export function clockSeconds(text: string): number {
  const all = [...text.matchAll(/(\d{1,2}):(\d{2})(?::(\d{2}))?/g)];
  if (!all.length) throw new Error(`no mm:ss in timer text "${text}"`);
  const [, a, b, c] = all[all.length - 1];
  return c !== undefined ? Number(a) * 3600 + Number(b) * 60 + Number(c) : Number(a) * 60 + Number(b);
}
export const timerSeconds = async (page: Page): Promise<number> => clockSeconds((await examTimer(page).textContent()) ?? "");

/** The visible question (radio group). */
export const currentQuestion = (page: Page): Locator => main(page).getByRole("radiogroup").filter({ visible: true }).first();
/** A visible option radio by its text. */
export const optionRadio = (page: Page, text: string): Locator =>
  main(page).getByRole("radio", { name: text, exact: true }).filter({ visible: true }).first();

export const palette = (page: Page): Locator => page.getByRole("navigation", { name: /question/i }).filter({ visible: true }).first();
export const paletteItem = (page: Page, n: number): Locator => {
  const name = new RegExp(`^(question\\s*|q\\s*)?${n}\\b`, "i");
  return palette(page).getByRole("button", { name }).or(palette(page).getByRole("link", { name })).first();
};

/** On small screens the palette may sit behind a toggle button named like "Questions" / "Question list". */
export async function openPalette(page: Page): Promise<void> {
  if (await palette(page).isVisible().catch(() => false)) return;
  const toggle = page.getByRole("button", { name: /^(questions?|all questions|question (list|palette)|palette)/i }).filter({ visible: true }).first();
  if (await toggle.count()) await toggle.click();
  await expect(palette(page)).toBeVisible();
}

/** Go to question n (1-based) with the palette. */
export async function gotoQuestion(page: Page, n: number, q?: ExamQuestionDto): Promise<void> {
  await openPalette(page);
  await paletteItem(page, n).click();
  if (q) await expect(currentQuestion(page)).toContainText(q.text);
}

/** Choose option `index` of question `q` (navigates there first with the palette). */
export async function answer(page: Page, q: ExamQuestionDto, index: number): Promise<void> {
  if (!(await main(page).getByText(q.text).filter({ visible: true }).count())) await gotoQuestion(page, q.position, q);
  // force: styled radios are often visually hidden inputs under a label; the click still selects the option.
  await optionRadio(page, q.options[index]).check({ force: true });
}

export const isAnswersPut = (method: string, url: string): boolean =>
  method === "PUT" && /\/me\/attempts\/[^/]+\/answers$/.test(new URL(url).pathname);
export const isSubmitPost = (method: string, url: string): boolean =>
  method === "POST" && /\/me\/attempts\/[^/]+\/submit$/.test(new URL(url).pathname);
export const isStartPost = (method: string, url: string): boolean =>
  method === "POST" && /\/me\/exams\/[^/]+\/attempts$/.test(new URL(url).pathname);

/** Text like "7 / 20", "7/20" or "7 out of 20". */
export const scoreText = (score: number, total: number): RegExp => new RegExp(`(^|\\D)${score}\\s*(/|out of|of)\\s*${total}(?!\\d)`, "i"); // page text runs together ("Score3 / 5")
/** 37.5 → /37\.5(0)?\s*%/ ; 40 → /40(\.0+)?\s*%/ */
export const percentText = (p: number): RegExp => {
  const [int, dec] = String(p).split(".");
  return new RegExp(`(^|[^\\d.])${int}${dec ? `\\.${dec}0?` : "(\\.0+)?"}\\s*%`);
};
/** Grade as a word ("A+" needs escaping). */
export const gradeText = (g: string): RegExp => new RegExp(`(^|[^A-Za-z])${g.replace("+", "\\+")}(?![A-Za-z+])`);

/** Does the page cancel beforeunload right now (warning before leaving)? */
export const warnsBeforeUnload = (page: Page): Promise<boolean> =>
  page.evaluate(() => {
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented || (e as unknown as { returnValue: unknown }).returnValue === false;
  });

/**
 * Match against the element's visible text (innerText), where separate boxes are on separate lines.
 * textContent glues them together ("Score 3 / 5" + "60%" → "3 / 560%"), which breaks number patterns.
 */
export async function expectVisibleText(loc: Locator, re: RegExp, opts: { timeout?: number } = {}): Promise<void> {
  await expect.poll(async () => (await loc.first().innerText().catch(() => "")), { timeout: opts.timeout ?? 7_000 }).toMatch(re);
}
export async function expectNoVisibleText(loc: Locator, re: RegExp, opts: { timeout?: number } = {}): Promise<void> {
  await expect.poll(async () => re.test(await loc.first().innerText().catch(() => "")), { timeout: opts.timeout ?? 7_000 }).toBe(false);
}
