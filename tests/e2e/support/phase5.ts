/**
 * Phase 5 (certificates) helpers: a certificate API client on top of the Phase 2 AuthClient (CSRF on every write),
 * `passedStudent()` / `failedStudent()` built on Phase 4 (a pass needs correct answers: support/qa-db.ts, read-only),
 * DTO assertions, the LOCAL-ONLY write helper `releaseCertificate(id)`, a QR decoder, a stateful page.route() mock
 * of the certificate endpoints for read-only UI tests, and ALL Phase 5 UI locators (one place to align at merge).
 *
 * Contract: packages/shared/src/api.ts (block "Phase 5: certificates": CertificateStatus, CertificateDto,
 * CertificateDetailDto, CertificateVerifyDto, AdmissionDetailDto.certificate, DashboardDto.counts.certificates),
 * schemas/portal.ts (revokeCertificateSchema), schemas/public.ts (certificateNoSchema), enums.ts
 * (EXAM_RULES.certificateDelayDays = 7).
 *
 * Every helper that POSTs must only run with ALLOW_WRITES=1; approving / revoking needs the QA admin (HAS_ADMIN);
 * passing and releasing need QA_DB_ENABLED (ALLOW_WRITES=1 + QA_DB_URL on localhost).
 *
 * ENV FLAGS (Phase 5):
 *  - QA_DB_URL                 as Phase 4 (read-only answer key) AND for releaseCertificate() (one guarded UPDATE).
 *  - QA_RATE_LIMIT_MULTIPLIER  the test API's RATE_LIMIT_MULTIPLIER (default 1). The "Email me" limit test sends
 *                              3 × multiplier emails and expects the next one to be 429; skipped when that is > 30
 *                              or when SKIP_RATE_LIMIT=1.
 *
 * UI ASSUMPTIONS (requested from the frontend; the PM aligns them at merge, every locator is below):
 *  - Routes: /dashboard/certificates (list), /dashboard/certificates/<id> (certificate page),
 *    public /certificate-verification?id=<certNo> (verifies automatically).
 *  - Test ids: certificate-card (one per certificate, data-status PENDING/AVAILABLE/REVOKED, contains the course
 *    name; PENDING shows the availableAt date; AVAILABLE has a link to /dashboard/certificates/<id>; REVOKED shows
 *    the reason), certificates-empty, certificate-view (the printable certificate), certificate-qr (the QR image,
 *    data-verify-url = CertificateDetailDto.verifyUrl), download-pdf, email-certificate, print-certificate.
 *    Admin /admin/admissions/<id>: certificate-panel (certNo + status word), revoke-certificate, restore-certificate
 *    (open dialogs role dialog/alertdialog), confirm-revoke, confirm-restore; the revoke dialog has a reason
 *    control ([name="reason"] or a textarea / textbox); Cancel is a button named /^(cancel|no|close|go back)/i.
 *  - Messages: PENDING page → text matching PENDING_TEXT ("available on …"); REVOKED page → REVOKED_TEXT (+ reason);
 *    unknown id → CERT_NOT_FOUND_TEXT; download 409 → PRINT_INSTEAD_TEXT ("Print / Save as PDF"); email 200 →
 *    EMAIL_SENT_TEXT; email 429 → TOO_MANY_TEXT. Verify page: VALID / REVOKED / NOT_FOUND texts as on the existing
 *    CertificateVerifier (VERIFY_TEXT).
 *  - Print: @media print hides the site header/footer and the action buttons; an @page rule says "landscape";
 *    the certificate fits A4 landscape width (1123 px at 96 dpi) and is wider than tall.
 *  - "Download PDF" is a button that fetches /me/certificates/<id>/pdf (so a 409 can show a message) and saves it
 *    as "<certNo>.pdf" (Playwright sees a download).
 */
import { resolve } from "node:path";
import { expect, type APIRequestContext, type APIResponse, type Locator, type Page, type PlaywrightWorkerArgs, type Route } from "@playwright/test";
import {
  COURSES,
  EXAM_RULES,
  certificateNoSchema,
  revokeCertificateSchema,
  type AdmissionDetailDto,
  type AttemptDto,
  type CertificateDetailDto,
  type CertificateDto,
  type CertificateStatus,
  type CertificateVerifyDto,
  type ResultDto,
} from "@vc/shared";
import { PNG } from "pngjs";
import jsQR from "jsqr";
import { ALLOW_WRITES, API_PREFIX, API_URL, WEB_URL, api } from "./env";
import { AuthClient, main, type Student } from "./phase2";
import { courseBySlug, kolkataYear, COURSE_SLUGS } from "./phase3";
import {
  answersWithCorrect,
  approvedStudent,
  expectFinishedAttempt,
  isIso,
  nullAnswers,
  startOk,
  submit,
  submitOk,
  test as phase4Test,
  type ExamStudent,
} from "./phase4";
import { QA_DB_ENABLED, QA_DB_SKIP_REASON, QA_DB_URL, dbHost } from "./qa-db";
import { health } from "./write-guard.setup";

type Playwright = PlaywrightWorkerArgs["playwright"];
const enc = encodeURIComponent;

/* ---------------------------------------------------------------- env + routes + contract facts */

export const CERTIFICATES_PATH = "/dashboard/certificates";
export const certificatePath = (id: string): string => `${CERTIFICATES_PATH}/${enc(id)}`;
export const CERTIFICATE_PATH_RE = /^\/dashboard\/certificates\/[^/]+\/?$/;
export const VERIFY_PAGE = "/certificate-verification";
export const verifyPagePath = (certNo: string): string => `${VERIFY_PAGE}?id=${enc(certNo)}`;

/** VCS-<year>-XXXXXX (certificateNoSchema alphabet). */
export const CERT_NO_RE = /^VCS-(\d{4})-[2-9A-HJKMNP-Z]{6}$/;
export const DELAY_DAYS = EXAM_RULES.certificateDelayDays;
export const DAY_MS = 86_400_000;
/** Email me: 3 per hour per student (contract), times the API's RATE_LIMIT_MULTIPLIER. */
export const EMAIL_LIMIT_PER_HOUR = 3;
export const QA_RATE_LIMIT_MULTIPLIER = Math.max(1, Number(process.env.QA_RATE_LIMIT_MULTIPLIER ?? "1") || 1);

/** Gate for everything that needs a pass (answer key) and/or the release helper. */
export const CERT_SKIP_REASON = QA_DB_SKIP_REASON;
export { QA_DB_ENABLED };

/** YYYY-MM-DD in Asia/Kolkata. */
export const istDate = (iso: string | Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/**
 * A date as the UI may print it (IST): "26 December 2026", "26 Dec 2026", "December 26, 2026", "26/12/2026",
 * "26-12-2026", "2026-12-26". Day may have a leading zero.
 */
export function dateText(iso: string): RegExp {
  const [y, m, d] = istDate(iso).split("-");
  const day = `0?${Number(d)}`;
  const mon = MONTHS[Number(m) - 1];
  const monRe = `(${mon}|${mon.slice(0, 3)}\\.?)`;
  const mm = `0?${Number(m)}`;
  return new RegExp(
    [`\\b${day}(st|nd|rd|th)?\\s+${monRe},?\\s+${y}`, `${monRe}\\s+${day}(st|nd|rd|th)?,?\\s+${y}`, `\\b${day}[/.-]${mm}[/.-]${y}`, `${y}-${m}-${d}`].join("|"),
    "i",
  );
}

/* ---------------------------------------------------------------- certificate API client */

export const listCertificates = (c: AuthClient): Promise<APIResponse> => c.request.get(c.url("/me/certificates"));
export const getCertificate = (c: AuthClient, id: string): Promise<APIResponse> => c.request.get(c.url(`/me/certificates/${enc(id)}`));
export const getCertificatePdf = (c: AuthClient, id: string): Promise<APIResponse> => c.request.get(c.url(`/me/certificates/${enc(id)}/pdf`));

async function post(c: AuthClient, path: string, data: unknown, csrf = true): Promise<APIResponse> {
  return c.request.fetch(c.url(path), { method: "POST", headers: csrf ? await c.csrfHeaders() : {}, data: data ?? {} });
}

export const emailCertificate = (c: AuthClient, id: string, opts: { csrf?: boolean } = {}): Promise<APIResponse> =>
  post(c, `/me/certificates/${enc(id)}/email`, {}, opts.csrf !== false);
export const revokeCertificate = (admin: AuthClient, id: string, reason: unknown, opts: { csrf?: boolean } = {}): Promise<APIResponse> =>
  post(admin, `/admin/certificates/${enc(id)}/revoke`, reason === undefined ? {} : { reason }, opts.csrf !== false);
export const restoreCertificate = (admin: AuthClient, id: string, opts: { csrf?: boolean } = {}): Promise<APIResponse> =>
  post(admin, `/admin/certificates/${enc(id)}/restore`, {}, opts.csrf !== false);

/** Public GET /certificates/verify/:certNo (no session). */
export const verifyRaw = (request: APIRequestContext, certNo: string): Promise<APIResponse> => request.get(api(`/certificates/verify/${enc(certNo)}`));
export async function verify(request: APIRequestContext, certNo: string): Promise<CertificateVerifyDto> {
  const res = await verifyRaw(request, certNo);
  expect(res.status(), `GET /certificates/verify/${certNo} → ${res.status()} ${await res.text()}`).toBe(200);
  return (await res.json()) as CertificateVerifyDto;
}

async function okJson<T>(res: APIResponse, status: number, what: string): Promise<T> {
  const text = await res.text();
  expect(res.status(), `${what} → ${res.status()} ${text}`).toBe(status);
  return JSON.parse(text) as T;
}

export const myCertificates = async (c: AuthClient): Promise<CertificateDto[]> => okJson<CertificateDto[]>(await listCertificates(c), 200, "GET /me/certificates");
export const certificateOk = async (c: AuthClient, id: string): Promise<CertificateDetailDto> =>
  okJson<CertificateDetailDto>(await getCertificate(c, id), 200, "GET /me/certificates/:id");
export const revokeOk = async (admin: AuthClient, id: string, reason: string): Promise<CertificateDto> =>
  okJson<CertificateDto>(await revokeCertificate(admin, id, reason), 200, "POST /admin/certificates/:id/revoke");
export const restoreOk = async (admin: AuthClient, id: string): Promise<CertificateDto> =>
  okJson<CertificateDto>(await restoreCertificate(admin, id), 200, "POST /admin/certificates/:id/restore");

export async function dashboardCertificates(c: AuthClient): Promise<number> {
  const res = await c.dashboard();
  expect(res.status()).toBe(200);
  return ((await res.json()) as { counts: { certificates: number } }).counts.certificates;
}

/** Outbox email with the (Phase 5) attachment metadata. Field names are tolerant until the backend lands. */
export interface OutboxAttachment {
  filename: string;
  contentType: string;
}
export interface OutboxMailWithAttachments {
  to: string;
  subject: string;
  text: string;
  createdAt: string;
  attachments: OutboxAttachment[];
}

/** GET /dev/outbox?to=<email> on the API, attachments normalised to {filename, contentType}. */
export async function outboxWithAttachments(request: APIRequestContext, email: string): Promise<OutboxMailWithAttachments[]> {
  const res = await request.get(api(`/dev/outbox?to=${enc(email)}`));
  if (res.status() !== 200) throw new Error(`GET /dev/outbox → ${res.status()} (is the API running with MAIL_DRIVER=outbox?)`);
  const raw = (await res.json()) as Array<Record<string, unknown>>;
  return raw.map((m) => ({
    to: String(m.to ?? ""),
    subject: String(m.subject ?? ""),
    text: String(m.text ?? ""),
    createdAt: String(m.createdAt ?? ""),
    attachments: (Array.isArray(m.attachments) ? (m.attachments as Array<Record<string, unknown>>) : []).map((a) => ({
      filename: String(a.filename ?? a.name ?? a.fileName ?? ""),
      contentType: String(a.contentType ?? a.mimeType ?? a.type ?? ""),
    })),
  }));
}

/* ---------------------------------------------------------------- DTO assertions */

export const STATUSES: CertificateStatus[] = ["PENDING", "AVAILABLE", "REVOKED"];

/** CertificateDto shape + internal consistency (status vs available vs revoked fields, delay rule). */
export function expectCertificateDto(c: CertificateDto): void {
  for (const k of ["id", "certNo", "courseSlug", "courseName", "grade", "marks"] as const) {
    expect(typeof c[k], k).toBe("string");
    expect(c[k].length, k).toBeGreaterThan(0);
  }
  expect(c.id, "certificate ids must not be sequential integers").not.toMatch(/^\d+$/);
  expect(c.certNo).toMatch(CERT_NO_RE);
  expect(c.marks).toMatch(/^\d+\/\d+$/);
  expect(typeof c.percent).toBe("number");
  expect(isIso(c.resultAt), "resultAt").toBe(true);
  expect(isIso(c.availableAt), "availableAt").toBe(true);
  expect(STATUSES).toContain(c.status);
  expect(c.available, "available === (status === AVAILABLE)").toBe(c.status === "AVAILABLE");
  if (c.status === "REVOKED") {
    expect(isIso(c.revokedAt), "revokedAt").toBe(true);
    expect(typeof c.revokeReason).toBe("string");
  } else {
    expect(c.revokedAt ?? null, "revokedAt only when REVOKED").toBeNull();
    expect(c.revokeReason ?? null, "revokeReason only when REVOKED").toBeNull();
  }
}

/** availableAt = resultAt + certificateDelayDays (to the second). */
export function expectDelayRule(c: CertificateDto): void {
  const diff = Date.parse(c.availableAt) - Date.parse(c.resultAt);
  expect(Math.abs(diff - DELAY_DAYS * DAY_MS), `availableAt - resultAt = ${diff} ms, expected ${DELAY_DAYS} days`).toBeLessThanOrEqual(1_000);
}

/** The certificate belongs to this result (marks, grade, percent, course, resultAt = submittedAt, cert year). */
export function expectMatchesResult(c: CertificateDto, r: ResultDto): void {
  expect(c.courseSlug).toBe(r.courseSlug);
  expect(c.courseName).toBe(r.courseName);
  expect(c.marks).toBe(`${r.score}/${r.total}`);
  expect(c.grade).toBe(r.grade);
  expect(c.percent).toBe(r.percent);
  expect(Math.abs(Date.parse(c.resultAt) - Date.parse(r.submittedAt)), "resultAt = attempt submittedAt").toBeLessThanOrEqual(1_000);
  expect(Number(c.certNo.match(CERT_NO_RE)![1]), "cert_no year = IST year").toBe(kolkataYear(c.resultAt));
}

/** Detail fields printed on the certificate match the student, course and attempt. */
export function expectDetailMatches(d: CertificateDetailDto, s: Student, r: ResultDto): void {
  expectCertificateDto(d);
  expect(d.status).toBe("AVAILABLE");
  expectMatchesResult(d, r);
  expect(d.student.fullName).toBe(s.fullName);
  expect(d.student.fatherName).toBe(s.fatherName);
  expect(d.student.regNo).toBe(s.regNo);
  const course = COURSES.find((c) => c.slug === r.courseSlug)!;
  expect(d.course).toMatchObject({ slug: course.slug, name: course.name, nameHi: course.nameHi, durationMonths: course.durationMonths });
  expect(d.issuedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  // issued_at ?? available_at (IST). Released "now" by the test, so either is today's IST date (or availableAt's).
  expect([istDate(d.availableAt), istDate()]).toContain(d.issuedOn);
  expectVerifyUrl(d.verifyUrl, d.certNo);
}

export function expectVerifyUrl(url: string, certNo: string): void {
  const u = new URL(url); // throws when not absolute
  expect(["http:", "https:"]).toContain(u.protocol);
  expect(url.endsWith(`/certificate-verification?id=${certNo}`), `verifyUrl ${url}`).toBe(true);
}

/** Exactly the public VALID fields. */
export const VALID_KEYS = ["certNo", "courseName", "grade", "issuedOn", "status", "studentName"];

/* ---------------------------------------------------------------- students with results */

export interface PassedStudent extends ExamStudent {
  attempt: AttemptDto;
  result: ResultDto;
  certificate: CertificateDto;
}

/** The one certificate for this course in GET /me/certificates (fails if there are 0 or several). */
export async function certificateFor(c: AuthClient, courseSlug: string): Promise<CertificateDto> {
  const list = await myCertificates(c);
  const mine = list.filter((x) => x.courseSlug === courseSlug);
  expect(mine, `exactly one certificate for ${courseSlug}: ${JSON.stringify(list).slice(0, 400)}`).toHaveLength(1);
  return mine[0];
}

/** Start + submit with every answer correct (LOCAL DB answer key). Returns the finished attempt and its result. */
export async function passExam(c: AuthClient, examId: string): Promise<{ attempt: AttemptDto; result: ResultDto }> {
  const a = await startOk(c, examId);
  const done = await submitOk(c, a.id, await answersWithCorrect(a, a.questions.length));
  const result = expectFinishedAttempt(done);
  expect(result.passed, "all-correct attempt passes").toBe(true);
  return { attempt: done, result };
}

/** Fresh student (own API_URL context) with a PASSED exam and its PENDING certificate. Dispose `ctx` after. */
export async function passedStudent(
  playwright: Playwright,
  mailRequest: APIRequestContext,
  admin: AuthClient,
  opts: { courseSlug?: string; tag?: string } = {},
): Promise<PassedStudent> {
  const s = await approvedStudent(playwright, mailRequest, admin, { tag: opts.tag ?? "cert", courseSlug: opts.courseSlug });
  const { attempt, result } = await passExam(s.client, s.exam.examId);
  const certificate = await certificateFor(s.client, s.exam.courseSlug);
  return { ...s, attempt, result, certificate };
}

/** Fresh student whose exam was submitted with no answers (0 %, failed). Dispose `ctx` after. */
export async function failedStudent(
  playwright: Playwright,
  mailRequest: APIRequestContext,
  admin: AuthClient,
): Promise<ExamStudent & { result: ResultDto }> {
  const s = await approvedStudent(playwright, mailRequest, admin, { tag: "cert-fail" });
  const a = await startOk(s.client, s.exam.examId);
  const res = await submit(s.client, a.id, { answers: nullAnswers(a) });
  expect(res.status()).toBe(200);
  const result = expectFinishedAttempt((await res.json()) as AttemptDto);
  expect(result.passed).toBe(false);
  return { ...s, result };
}

/**
 * Phase 4 fixtures + `passed` (PENDING certificate) and `released` (same, released with the LOCAL DB helper).
 * Need ALLOW_WRITES, HAS_ADMIN and QA_DB_ENABLED (gate the describe).
 */
export const test = phase4Test.extend<{ passed: PassedStudent; released: PassedStudent }>({
  passed: async ({ playwright, request, admin }, use) => {
    const s = await passedStudent(playwright, request, admin);
    await use(s);
    await s.ctx.dispose();
  },
  released: async ({ playwright, request, admin }, use) => {
    const s = await passedStudent(playwright, request, admin, { tag: "cert-rel" });
    await releaseCertificate(s.certificate.id);
    s.certificate = await certificateFor(s.client, s.exam.courseSlug);
    expect(s.certificate.status, "released certificate is AVAILABLE").toBe("AVAILABLE");
    await use(s);
    await s.ctx.dispose();
  },
});
export { expect };

/* ---------------------------------------------------------------- LOCAL-ONLY release helper (the only DB write) */

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
/** The ONE statement this helper may run. Parameterised; never built from input. */
const RELEASE_SQL = "update certificates set available_at = now() - interval '1 minute' where id = $1::uuid";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PgWriteClient {
  connect(): Promise<void>;
  query(sql: string, params: unknown[]): Promise<{ rowCount: number | null }>;
  end(): Promise<void>;
}
type PgWriteModule = { Client: new (cfg: { connectionString: string; statement_timeout?: number }) => PgWriteClient };

let releaseVerified: Promise<void> | undefined;

/** Same guards as qa-db, plus: the website's /api reaches the same API process (instance) as API_URL. */
async function verifyReleaseAllowed(): Promise<void> {
  if (!ALLOW_WRITES) throw new Error("[release] refused: ALLOW_WRITES=1 is not set");
  if (QA_DB_URL === "" || !LOCAL_HOSTS.has(dbHost(QA_DB_URL))) {
    throw new Error(`[release] refused: QA_DB_URL host "${dbHost(QA_DB_URL)}" is not localhost / 127.0.0.1`);
  }
  const [direct, viaWeb] = await Promise.all([health(API_URL), health(WEB_URL)]);
  if (direct.dbLocal !== true) throw new Error(`[release] refused: ${API_URL} does not report dbLocal: true`);
  if (viaWeb.dbLocal !== true) throw new Error(`[release] refused: the API behind ${WEB_URL}/api does not report dbLocal: true`);
  if (!direct.instance || direct.instance !== viaWeb.instance) {
    throw new Error(`[release] refused: ${WEB_URL}/api and ${API_URL} are different API processes`);
  }
}

/**
 * !!! TEST-ONLY, LOCAL-ONLY. Makes ONE certificate available now: `available_at = now() - 1 minute` (instead of
 * waiting certificateDelayDays). Runs exactly RELEASE_SQL with the id as its only parameter, and refuses:
 *  - unless ALLOW_WRITES=1, QA_DB_URL's host is localhost/127.0.0.1/::1, API_URL and WEB_URL/api both report
 *    dbLocal: true and the same `instance` (checked once per worker, then the host again before each connect);
 *  - any id that is not a UUID (so nothing but a single row id ever reaches the statement);
 *  - and throws (after a no-op) when the UPDATE did not touch exactly one row: then QA_DB_URL is not the
 *    database the test API uses.
 * NEVER point QA_DB_URL at Neon or at the database in apps/api/.env.
 */
export async function releaseCertificate(id: string): Promise<void> {
  if (typeof id !== "string" || !UUID_RE.test(id)) throw new Error(`[release] refused: "${String(id).slice(0, 60)}" is not a certificate UUID`);
  releaseVerified ??= verifyReleaseAllowed();
  await releaseVerified;
  if (!LOCAL_HOSTS.has(dbHost(QA_DB_URL))) throw new Error("[release] QA_DB_URL is not local");
  const pgPath = resolve(__dirname, "../../../apps/api/node_modules/pg");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pg = require(pgPath) as PgWriteModule;
  const client = new pg.Client({ connectionString: QA_DB_URL, statement_timeout: 10_000 });
  await client.connect();
  try {
    const { rowCount } = await client.query(RELEASE_SQL, [id]);
    if (rowCount !== 1) {
      throw new Error(`[release] certificate ${id} not found in QA_DB_URL (rowCount ${rowCount}): it is not the database the test API uses`);
    }
  } finally {
    await client.end();
  }
}

/* ---------------------------------------------------------------- QR decoding */

function decodeRgba(data: Uint8Array, width: number, height: number): string | null {
  const r = jsQR(new Uint8ClampedArray(data.buffer, data.byteOffset, data.byteLength), width, height, { inversionAttempts: "attemptBoth" });
  return r?.data ?? null;
}

/** Nearest-neighbour upscale (small QR images decode more reliably at 3x). */
function upscale(data: Uint8Array, width: number, height: number, k: number): Uint8Array {
  const out = new Uint8Array(width * k * height * k * 4);
  for (let y = 0; y < height * k; y++) {
    for (let x = 0; x < width * k; x++) {
      const src = (Math.floor(y / k) * width + Math.floor(x / k)) * 4;
      const dst = (y * width * k + x) * 4;
      out[dst] = data[src];
      out[dst + 1] = data[src + 1];
      out[dst + 2] = data[src + 2];
      out[dst + 3] = 255;
    }
  }
  return out;
}

/** Decode a QR code from a PNG buffer (throws if none is found). */
export function decodeQrPng(png: Buffer): string {
  const img = PNG.sync.read(png);
  const found = decodeRgba(img.data, img.width, img.height) ?? decodeRgba(upscale(img.data, img.width, img.height, 3), img.width * 3, img.height * 3);
  if (!found) throw new Error(`no QR code found in a ${img.width}x${img.height} screenshot`);
  return found;
}

/** Screenshot the element (with a white margin as quiet zone) and decode its QR code. */
export async function decodeQr(el: Locator): Promise<string> {
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  if (!box) throw new Error("QR element has no box");
  const page = el.page();
  const pad = 12;
  await el.evaluate((n, p) => {
    (n as HTMLElement).style.outline = `${p}px solid #fff`;
  }, pad);
  try {
    const shot = await page.screenshot({
      clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + 2 * pad, height: box.height + 2 * pad },
      animations: "disabled",
    });
    return decodeQrPng(shot);
  } finally {
    await el.evaluate((n) => {
      (n as HTMLElement).style.outline = "";
    });
  }
}

/** Same path + query on WEB_URL's origin (the QR names the first WEB_ORIGIN, which may be the public domain). */
export function onWebOrigin(url: string): string {
  const u = new URL(url);
  return `${WEB_URL}${u.pathname}${u.search}`;
}

/* ---------------------------------------------------------------- mock data (UI tests) */

export const MOCK_CERT_ID = "0190a0a0-5555-7000-8000-000000000001";
export const MOCK_CERT_NO = `VCS-${kolkataYear()}-7K3QX9`;
export const MOCK_REVOKE_REASON = "Issued with a wrong name; a corrected certificate will follow.";

/** A CertificateDetailDto in the given status (dates consistent with the 7-day rule). */
export function mockCertificate(status: CertificateStatus = "AVAILABLE", over: Partial<CertificateDetailDto> = {}): CertificateDetailDto {
  const c = courseBySlug(over.courseSlug ?? COURSE_SLUGS[0]);
  const now = Date.now();
  const resultAt = new Date(status === "PENDING" ? now - 2 * DAY_MS : now - 10 * DAY_MS).toISOString();
  const availableAt = new Date(Date.parse(resultAt) + DELAY_DAYS * DAY_MS).toISOString();
  const certNo = over.certNo ?? MOCK_CERT_NO;
  return {
    id: MOCK_CERT_ID,
    certNo,
    courseSlug: c.slug,
    courseName: c.name,
    grade: "A",
    marks: "17/20",
    percent: 85,
    resultAt,
    availableAt,
    status,
    available: status === "AVAILABLE",
    ...(status === "REVOKED" ? { revokedAt: new Date(now - DAY_MS).toISOString(), revokeReason: MOCK_REVOKE_REASON } : {}),
    student: { fullName: "Qamock Student", fatherName: "Qa Father", regNo: "VCS26-000999" },
    course: { slug: c.slug, name: c.name, nameHi: c.nameHi, durationMonths: c.durationMonths },
    issuedOn: istDate(availableAt),
    verifyUrl: `${WEB_URL}/certificate-verification?id=${certNo}`,
    ...over,
  };
}

/** The list part of a detail (what GET /me/certificates and the admin panel get). */
export const toCertificateDto = (d: CertificateDetailDto): CertificateDto => {
  const { student: _s, course: _c, issuedOn: _i, verifyUrl: _v, ...dto } = d;
  return dto;
};

/** A minimal valid one-page PDF (for mocked downloads). */
export const TINY_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj " +
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 842 595]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
  "latin1",
);

export interface CertMockOptions {
  /** Certificates of the mocked student (mutable; read on every request). */
  certificates?: CertificateDetailDto[];
  /** Admissions whose `.certificate` the admin revoke/restore mocks keep in sync (same array given to mockPortal). */
  admissions?: AdmissionDetailDto[];
  /** GET /pdf status: 200 (TINY_PDF) or 409 (Hindi name: use Print). Default 200. */
  pdfStatus?: 200 | 409;
  /** POST /email status. Default 200. */
  emailStatus?: 200 | 409 | 429;
  /** Delay before answering POST /email (ms), so a double click hits a pending request. */
  emailDelayMs?: number;
  /** Override GET /certificates/verify/:certNo answers by certNo (default: derived from `certificates`). */
  verify?: Record<string, CertificateVerifyDto>;
}

export interface CertMock {
  certificates: CertificateDetailDto[];
  pdfs: string[];
  emails: string[];
  revokes: { id: string; body: unknown }[];
  restores: string[];
  verifies: string[];
}

const fulfill = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const PENDING_MESSAGE = (c: CertificateDto) => `Your certificate will be available on ${istDate(c.availableAt)}.`;
const REVOKED_MESSAGE = (c: CertificateDto) => `This certificate has been revoked: ${c.revokeReason ?? ""}`;

/** What the public verify endpoint answers for a mocked certificate. */
export function verifyFor(c: CertificateDetailDto | undefined): CertificateVerifyDto {
  if (!c || c.status === "PENDING") return { status: "NOT_FOUND" };
  if (c.status === "REVOKED") return { status: "REVOKED", certNo: c.certNo };
  return { status: "VALID", certNo: c.certNo, studentName: c.student.fullName, courseName: c.courseName, grade: c.grade, issuedOn: c.issuedOn };
}

/**
 * Stateful mock of the Phase 5 endpoints: student list / detail (403 PENDING + REVOKED with messages, 404 unknown)
 * / pdf / email, admin revoke / restore (validated with revokeCertificateSchema; 409 rules), public verify.
 * Register AFTER blockApiWrites() and mockPortal() (later routes win).
 */
export async function mockCertificates(page: Page, opts: CertMockOptions = {}): Promise<CertMock> {
  const state: CertMock = { certificates: opts.certificates ?? [], pdfs: [], emails: [], revokes: [], restores: [], verifies: [] };
  const find = (id: string) => state.certificates.find((c) => c.id === id);
  const syncAdmissions = (c: CertificateDetailDto) => {
    for (const a of opts.admissions ?? []) if (a.certificate?.id === c.id) a.certificate = toCertificateDto(c);
  };
  const notFound = { error: { code: "NOT_FOUND", message: "Certificate not found" } };

  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) : url.pathname;
    const method = req.method();

    if (method === "GET" && path === "/me/certificates") return fulfill(route, 200, state.certificates.map(toCertificateDto));

    let m = path.match(/^\/me\/certificates\/([^/]+)(\/pdf|\/email)?$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      const tail = m[2] ?? "";
      const c = find(id);
      if (tail === "/pdf" && method === "GET") state.pdfs.push(id);
      if (tail === "/email" && method === "POST") {
        state.emails.push(id);
        if (opts.emailDelayMs) await new Promise((r) => setTimeout(r, opts.emailDelayMs));
      }
      if (!c) return fulfill(route, 404, notFound);
      if (c.status === "PENDING") return fulfill(route, 403, { error: { code: "FORBIDDEN", message: PENDING_MESSAGE(c) } });
      if (c.status === "REVOKED") return fulfill(route, 403, { error: { code: "FORBIDDEN", message: REVOKED_MESSAGE(c) } });
      if (tail === "" && method === "GET") return fulfill(route, 200, c);
      if (tail === "/pdf" && method === "GET") {
        if (opts.pdfStatus === 409) {
          return fulfill(route, 409, { error: { code: "CONFLICT", message: "Please use Print / Save as PDF on the certificate page." } });
        }
        return route.fulfill({
          status: 200,
          contentType: "application/pdf",
          headers: { "content-disposition": `attachment; filename="${c.certNo}.pdf"`, "cache-control": "no-store" },
          body: TINY_PDF,
        });
      }
      if (tail === "/email" && method === "POST") {
        if (opts.emailStatus === 429) return fulfill(route, 429, { error: { code: "RATE_LIMITED", message: "Too many requests. Please try again later." } });
        if (opts.emailStatus === 409) {
          return fulfill(route, 409, { error: { code: "CONFLICT", message: "Please use Print / Save as PDF on the certificate page." } });
        }
        return fulfill(route, 200, { ok: true });
      }
      return route.fallback();
    }

    m = path.match(/^\/admin\/certificates\/([^/]+)\/(revoke|restore)$/);
    if (m && method === "POST") {
      const id = decodeURIComponent(m[1]);
      const c = find(id);
      if (m[2] === "revoke") {
        let body: unknown = null;
        try {
          body = JSON.parse(req.postData() ?? "null");
        } catch {
          body = null;
        }
        state.revokes.push({ id, body });
        if (!c) return fulfill(route, 404, notFound);
        const parsed = revokeCertificateSchema.safeParse(body);
        if (!parsed.success) {
          return fulfill(route, 422, { error: { code: "VALIDATION_FAILED", message: "Please give a reason", fields: { reason: "Please give a reason" } } });
        }
        if (c.status === "REVOKED") return fulfill(route, 409, { error: { code: "CONFLICT", message: "Already revoked." } });
        Object.assign(c, { status: "REVOKED", available: false, revokedAt: new Date().toISOString(), revokeReason: parsed.data.reason });
      } else {
        state.restores.push(id);
        if (!c) return fulfill(route, 404, notFound);
        if (c.status !== "REVOKED") return fulfill(route, 409, { error: { code: "CONFLICT", message: "This certificate is not revoked." } });
        const status: CertificateStatus = Date.parse(c.availableAt) <= Date.now() ? "AVAILABLE" : "PENDING";
        Object.assign(c, { status, available: status === "AVAILABLE" });
        delete c.revokedAt;
        delete c.revokeReason;
      }
      syncAdmissions(c);
      return fulfill(route, 200, toCertificateDto(c));
    }

    m = path.match(/^\/certificates\/verify\/([^/]+)$/);
    if (m && method === "GET") {
      const certNo = decodeURIComponent(m[1]);
      state.verifies.push(certNo);
      const parsed = certificateNoSchema.safeParse(certNo);
      if (!parsed.success) {
        return fulfill(route, 422, { error: { code: "VALIDATION_FAILED", message: "Enter a Certificate ID like VCS-2026-XXXXXX", fields: { certNo: "Enter a Certificate ID like VCS-2026-XXXXXX" } } });
      }
      const fixed = opts.verify?.[parsed.data];
      return fulfill(route, 200, fixed ?? verifyFor(state.certificates.find((c) => c.certNo === parsed.data)));
    }
    return route.fallback();
  });
  return state;
}

export const isEmailPost = (method: string, url: string): boolean => method === "POST" && /\/me\/certificates\/[^/]+\/email$/.test(new URL(url).pathname);
export const isPdfGet = (method: string, url: string): boolean => method === "GET" && /\/me\/certificates\/[^/]+\/pdf$/.test(new URL(url).pathname);
export const isRevokePost = (method: string, url: string): boolean => method === "POST" && /\/admin\/certificates\/[^/]+\/revoke$/.test(new URL(url).pathname);
export const isRestorePost = (method: string, url: string): boolean => method === "POST" && /\/admin\/certificates\/[^/]+\/restore$/.test(new URL(url).pathname);

/* ---------------------------------------------------------------- UI locators (align with apps/web here only) */

export const TID = {
  card: "certificate-card",
  empty: "certificates-empty",
  view: "certificate-view",
  qr: "certificate-qr",
  download: "download-pdf",
  email: "email-certificate",
  print: "print-certificate",
  panel: "certificate-panel",
  revoke: "revoke-certificate",
  restore: "restore-certificate",
  confirmRevoke: "confirm-revoke",
  confirmRestore: "confirm-restore",
} as const;

export const byTid = (scope: Page | Locator, id: string): Locator => scope.getByTestId(id);
/** Cards in the list; `status` filters by data-status. */
export const certCards = (page: Page, status?: CertificateStatus): Locator =>
  status ? main(page).locator(`[data-testid="${TID.card}"][data-status="${status}"]`) : main(page).getByTestId(TID.card);
export const certCard = (page: Page, courseName: string): Locator => main(page).getByTestId(TID.card).filter({ hasText: courseName }).first();
/** The "view" link inside an AVAILABLE card (href ends with the certificate id). */
export const viewLink = (card: Locator, id: string): Locator => card.locator(`a[href$="/${id}"], a[href$="/${enc(id)}"]`).first();
export const certView = (page: Page): Locator => page.getByTestId(TID.view);
export const certQr = (page: Page): Locator => page.getByTestId(TID.qr).filter({ visible: true }).first();
export const downloadButton = (page: Page): Locator => page.getByTestId(TID.download).filter({ visible: true }).first();
export const emailButton = (page: Page): Locator => page.getByTestId(TID.email).filter({ visible: true }).first();
export const printCertButton = (page: Page): Locator => page.getByTestId(TID.print).filter({ visible: true }).first();
export const certPanel = (page: Page): Locator => main(page).getByTestId(TID.panel);
export const revokeButton = (page: Page): Locator => page.getByTestId(TID.revoke).filter({ visible: true }).first();
export const restoreButton = (page: Page): Locator => page.getByTestId(TID.restore).filter({ visible: true }).first();
export const confirmRevoke = (page: Page): Locator => page.getByTestId(TID.confirmRevoke).filter({ visible: true }).first();
export const confirmRestore = (page: Page): Locator => page.getByTestId(TID.confirmRestore).filter({ visible: true }).first();
export const certDialog = (page: Page): Locator => page.getByRole("dialog").or(page.getByRole("alertdialog")).filter({ visible: true }).first();
export const reasonInput = (page: Page): Locator =>
  certDialog(page).locator('[name="reason"]').or(certDialog(page).locator("textarea")).or(certDialog(page).getByRole("textbox")).first();
export const cancelInDialog = (page: Page): Locator => certDialog(page).getByRole("button", { name: /^(cancel|no|close|go back|keep)/i }).first();

/** Verify page (existing CertificateVerifier): the input is name="certNo". */
export const verifyInput = (page: Page): Locator => main(page).locator('[name="certNo"]');

export const PENDING_TEXT = /available (on|from)|will be (ready|available)|not (yet )?available/i;
export const REVOKED_TEXT = /revoked|cancell?ed|no longer valid/i;
export const CERT_NOT_FOUND_TEXT = /not found|does ?n[o']t exist|no (such )?certificate|could not find|couldn't find/i;
export const PRINT_INSTEAD_TEXT = /print\s*(\/|or)\s*save as pdf|save as pdf|use print/i;
export const EMAIL_SENT_TEXT = /sent|emailed|check your (e-?mail|inbox)/i;
export const TOO_MANY_TEXT = /too many|try again later|limit|later/i;
export const REASON_REQUIRED_TEXT = /reason|required|at least 3/i;
export const VERIFY_TEXT = {
  VALID: /valid certificate|certificate is valid|\bvalid\b/i,
  REVOKED: /revoked/i,
  NOT_FOUND: /no certificate found|not found|could not find/i,
} as const;

/** Stub window.print (count calls in window.__qaPrinted). Call before page.goto. */
export async function stubPrint(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __qaPrinted: number; print: () => void };
    w.__qaPrinted = 0;
    w.print = () => {
      w.__qaPrinted += 1;
    };
  });
}
export const printedCount = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __qaPrinted: number }).__qaPrinted);

/** True if a stylesheet has an @page rule whose size mentions "landscape" (also inside @media print). */
export async function hasLandscapePageRule(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const walk = (rules: CSSRuleList): boolean => {
      for (const r of Array.from(rules)) {
        if ((r.constructor.name === "CSSPageRule" || r.type === 6) && /size\s*:\s*[^;]*landscape/i.test(r.cssText)) return true;
        const nested = (r as CSSGroupingRule).cssRules;
        if (nested && walk(nested)) return true;
      }
      return false;
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        if (walk(sheet.cssRules)) return true;
      } catch {
        /* cross-origin sheet */
      }
    }
    return Array.from(document.querySelectorAll("style")).some((s) => /@page[^{]*\{[^}]*size\s*:\s*[^;}]*landscape/i.test(s.textContent ?? ""));
  });
}

/** A4 landscape at 96 dpi: 297 × 210 mm = 1123 × 794 px. */
export const A4_LANDSCAPE = { width: 1123, height: 794 } as const;
