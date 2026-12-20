/**
 * Phase 6 (admin panel) helpers: an API client for EVERY /admin/* endpoint of the contract (CSRF on every write,
 * PUT/DELETE included), the route table used by the role matrix, the STAFF fixture (a throwaway staff account made
 * by the QA admin and deleted afterwards), CSV builders/parsers for the question import, DTO / secret-leak
 * assertions, a stateful page.route() mock of the whole admin API for read-only UI tests, and ALL Phase 6 UI
 * locators and message regexes (ONE place to align with apps/web at merge).
 *
 * Contract: packages/shared/src/api.ts (block "Phase 6: admin panel": endpoint list, ROLE MATRIX, Admin*Dto,
 * NotificationDto/NotificationListDto, STAMP_ORDER_FLOW, QUESTION_CSV_FIELD/COLUMNS/LIMITS, GALLERY_IMAGE_FIELD,
 * DashboardDto.unreadNotifications), schemas/admin.ts (every request body and query).
 *
 * Every helper that writes must only run with ALLOW_WRITES=1 (write guard: local DB, in-memory uploads, outbox mail);
 * admin helpers need QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD (HAS_ADMIN). The STAFF fixture needs both.
 *
 * ENV FLAGS (Phase 6): none new. Gallery upload tests additionally require GET /health → filesLocal: true (checked
 * at run time; the write guard already insists on it when ALLOW_WRITES=1).
 *
 * UI ASSUMPTIONS (requested from the two frontend developers; the PM aligns them at merge, every locator is below):
 *  - Routes: ADMIN_PAGES / STAFF_PAGES / ADMIN_ONLY_PAGES below; student page /dashboard/notifications.
 *  - Admin menu: <nav aria-label="Admin menu"> (exists today in AdminShell) with one <a href="/admin/…"> per page.
 *    STAFF never sees links to ADMIN_ONLY pages; ADMIN sees all.
 *  - A STAFF user opening an ADMIN_ONLY page sees [data-testid=admin-only-panel] (and none of the page's controls).
 *  - Test ids (A, operations): admin-stats, stat-card (data-key = "<group>.<field>" of AdminStatsDto, e.g.
 *    "admissions.pending"; contains the number and a link to the filtered list, see STAT_LINKS), data-table,
 *    pagination (contains a link/button named /next/i and /prev/i), search-box (the <input> or a wrapper of it),
 *    status-filter (a <select>, or a wrapper of one, or buttons/tabs named by the status word), csv-download,
 *    admin-only-panel, student-row, unlock-account, result-row, certificate-row, enquiry-row, stamp-order-row,
 *    order-status-action (data-to = target status; rendered in the row ONLY for STAMP_ORDER_FLOW[status]),
 *    notification-form, notification-history, user-row (data-me="true" on my own row, optional), add-user,
 *    audit-row, notification-item (data-read="true|false"), mark-all-read, unread-badge (text = unread count; absent
 *    or empty at 0).
 *  - Test ids (B, content): course-row (data-slug, data-active), add-course, course-form, exam-row (data-course),
 *    exam-settings, no-questions-badge, question-row (data-used), add-question, question-form, csv-import (contains
 *    input[type=file]), csv-preview, csv-errors, csv-commit, csv-template, csv-export, janseva-row, stamp-type-row,
 *    gallery-item, gallery-upload, bank-form, contact-form.
 *  - List pages keep page / q / status in the URL query (?page=2&q=…&status=NEW) and send the same to the API.
 *  - Form controls use the schema field names: course-form [name=slug|name|nameHi|category|durationMonths|fee|
 *    description]; question-form [name=text], four option inputs whose name starts with "option" (options.0…,
 *    options[0]…, optionA…), [name=correctIndex] (select or radios); notification-form [name=audience] (select or
 *    radios ALL/STUDENT), [name=regNo], [name=title], [name=body]; user dialog [name=email|role|password];
 *    bank-form [name=accountName|bankName|accountNo|ifsc|branch|upiId]; contact-form phone inputs named phones.*.
 *    Validation messages are the shared Zod messages (FORM_TEXT below).
 *  - Edit course: the course-form's slug control is disabled or readOnly; a new course has it editable.
 *  - Confirmations use role dialog/alertdialog: sending to ALL, deleting a gallery image, deleting a user,
 *    (optionally) a stamp-order status change. Cancel button /^(cancel|no|close|go back|keep)/i.
 *  - CSV import: choosing a file sends POST …/import?dryRun=1 (by itself or after a button /preview|check|validate|
 *    upload/i); csv-preview then shows the counts; csv-commit sends the real import; a 422 shows csv-errors with each
 *    "row N" message and no csv-commit (or a disabled one).
 *  - The portal and admin pages fetch through the same-origin /api/v1 proxy from the browser (mocks rely on it).
 */
import {
  expect,
  type APIRequestContext,
  type APIResponse,
  type Locator,
  type Page,
  type PlaywrightWorkerArgs,
  type Request,
  type Route,
} from "@playwright/test";
import {
  COURSES,
  EXAM_RULES,
  GALLERY_IMAGE_FIELD,
  JANSEVA_GROUPS,
  QUESTION_CSV_COLUMNS,
  QUESTION_CSV_FIELD,
  QUESTION_CSV_LIMITS,
  STAMP_ORDER_FLOW,
  STAMP_TYPES,
  bankDetailsSchema,
  contactSettingsSchema,
  courseSchema,
  courseUpdateSchema,
  createStaffSchema,
  examSettingsSchema,
  markNotificationsReadSchema,
  questionSchema,
  questionUpdateSchema,
  sendNotificationSchema,
  updateStaffSchema,
  type AdminCertificateRowDto,
  type AdminCourseDto,
  type AdminEnquiryDto,
  type AdminExamDto,
  type AdminGalleryImageDto,
  type AdminJansevaServiceDto,
  type AdminNotificationRowDto,
  type AdminQuestionDto,
  type AdminResultRowDto,
  type AdminSettingsDto,
  type AdminStampOrderDto,
  type AdminStampTypeDto,
  type AdminStatsDto,
  type AdminStudentDetailDto,
  type AdminStudentRowDto,
  type AdminUserDto,
  type AuditLogDto,
  type BankDetailsDto,
  type ContactSettingsDto,
  type CourseInput,
  type MeDto,
  type NotificationDto,
  type NotificationListDto,
  type Paginated,
  type QuestionImportResultDto,
  type Role,
  type StampOrderStatus,
} from "@vc/shared";
import { ALLOW_WRITES, API_PREFIX, API_URL, HAS_ADMIN, QA_ADMIN_EMAIL, WEB_URL, api } from "./env";
import { QA_TAG, TINY_PNG } from "./phase1";
import { AuthClient, main, rand, type UploadFile } from "./phase2";
import { MOCK_REG_NO, fakeDashboard, newApiStudent, type ApiStudent } from "./phase3";
import { test as phase4Test } from "./phase4";

type Playwright = PlaywrightWorkerArgs["playwright"];
type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
export type Query = Record<string, string | number | boolean | undefined>;
const enc = encodeURIComponent;

/* ================================================================ routes + contract facts */

/** Admin UI pages a STAFF user may use. */
export const STAFF_PAGES = [
  "/admin",
  "/admin/admissions",
  "/admin/students",
  "/admin/results",
  "/admin/certificates",
  "/admin/enquiries",
  "/admin/stamp-orders",
  "/admin/notifications",
  "/admin/account",
] as const;
/** Admin UI pages for ADMIN only (STAFF sees admin-only-panel). */
export const ADMIN_ONLY_PAGES = [
  "/admin/courses",
  "/admin/exams",
  "/admin/janseva-services",
  "/admin/stamp-types",
  "/admin/gallery",
  "/admin/settings",
  "/admin/users",
  "/admin/audit-log",
] as const;
export const studentPath = (id: string): string => `/admin/students/${enc(id)}`;
export const questionsPath = (examId: string): string => `/admin/exams/${enc(examId)}/questions`;
export const NOTIFICATIONS_PAGE = "/dashboard/notifications";

/** UUID-shaped id that never exists. */
export const DUMMY_ID = "0190a0a0-6666-7000-8000-00000000d00d";
/** A slug with the right shape that no course will ever have. */
export const DUMMY_SLUG = "qa-no-such-course-zz";
/** Malformed ids: contract says → 404, never 500. */
export const MALFORMED_IDS = ["not-a-uuid", "1", "' OR 1=1--", "0190a0a0-6666-7000-8000", "x".repeat(300)];
export const MALFORMED_SLUGS = ["Not A Slug!", "' OR 1=1--", "a".repeat(300)];

export const LIST_DEFAULT_LIMIT = 20;
export const CSV_COLUMNS: readonly string[] = QUESTION_CSV_COLUMNS;
export const CSV_MAX_ROWS = QUESTION_CSV_LIMITS.maxRows;
export const CSV_MAX_BYTES = QUESTION_CSV_LIMITS.maxBytes;
export { STAMP_ORDER_FLOW, QUESTION_CSV_FIELD, GALLERY_IMAGE_FIELD };
export const STAMP_STATUSES: StampOrderStatus[] = ["NEW", "CONFIRMED", "READY", "DELIVERED", "CANCELLED"];

/** Gallery upload/delete needs uploads kept on this machine (in-memory storage). */
export async function filesLocal(request: APIRequestContext): Promise<boolean> {
  const res = await request.get(api("/health"));
  if (res.status() !== 200) return false;
  return ((await res.json()) as { filesLocal?: boolean }).filesLocal === true;
}
export const FILES_LOCAL_SKIP_REASON = "gallery uploads need the test API to keep files in memory (GET /health → filesLocal: true)";

/* ================================================================ API client (CSRF on every write) */

export function qs(query: Query = {}): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export interface CallOptions {
  data?: unknown;
  multipart?: Record<string, string | UploadFile>;
  csrf?: boolean;
  query?: Query;
  headers?: Record<string, string>;
}

/** Any request on the client's origin. Writes fetch a fresh CSRF token first unless `csrf: false`. */
export async function call(c: AuthClient, method: Method, path: string, opts: CallOptions = {}): Promise<APIResponse> {
  const url = c.url(path) + qs(opts.query);
  if (method === "GET") return c.request.get(url, { headers: opts.headers });
  const headers = { ...(opts.csrf === false ? {} : await c.csrfHeaders()), ...opts.headers };
  const body = opts.multipart ? { multipart: opts.multipart } : method === "DELETE" && opts.data === undefined ? {} : { data: opts.data ?? {} };
  return c.request.fetch(url, { method, headers, ...body });
}

export async function okJson<T>(res: APIResponse, status: number | number[], what: string): Promise<T> {
  const text = await res.text();
  const allowed = Array.isArray(status) ? status : [status];
  expect(allowed, `${what} → ${res.status()} ${text.slice(0, 500)}`).toContain(res.status());
  return (text ? JSON.parse(text) : undefined) as T;
}

// --- operations (STAFF + ADMIN)
export const getStats = (c: AuthClient) => call(c, "GET", "/admin/stats");
export const listStudents = (c: AuthClient, q: Query = {}) => call(c, "GET", "/admin/students", { query: q });
export const getStudent = (c: AuthClient, id: string) => call(c, "GET", `/admin/students/${enc(id)}`);
export const unlockStudent = (c: AuthClient, id: string, o: { csrf?: boolean } = {}) => call(c, "POST", `/admin/students/${enc(id)}/unlock`, { csrf: o.csrf });
export const studentsCsv = (c: AuthClient, q: Query = {}) => call(c, "GET", "/admin/students/export.csv", { query: q });
export const listResults = (c: AuthClient, q: Query = {}) => call(c, "GET", "/admin/results", { query: q });
export const resultsCsv = (c: AuthClient, q: Query = {}) => call(c, "GET", "/admin/results/export.csv", { query: q });
export const listCertificatesAdmin = (c: AuthClient, q: Query = {}) => call(c, "GET", "/admin/certificates", { query: q });
export const listEnquiries = (c: AuthClient, q: Query = {}) => call(c, "GET", "/admin/enquiries", { query: q });
export const patchEnquiry = (c: AuthClient, id: string, data: unknown, o: { csrf?: boolean } = {}) => call(c, "PATCH", `/admin/enquiries/${enc(id)}`, { data, csrf: o.csrf });
export const listStampOrders = (c: AuthClient, q: Query = {}) => call(c, "GET", "/admin/stamp-orders", { query: q });
export const patchStampOrder = (c: AuthClient, id: string, data: unknown) => call(c, "PATCH", `/admin/stamp-orders/${enc(id)}`, { data });
export const sendNotification = (c: AuthClient, data: unknown, o: { csrf?: boolean } = {}) => call(c, "POST", "/admin/notifications", { data, csrf: o.csrf });
export const listSentNotifications = (c: AuthClient, q: Query = {}) => call(c, "GET", "/admin/notifications", { query: q });
// --- content (ADMIN only)
export const listCourses = (c: AuthClient) => call(c, "GET", "/admin/courses");
export const createCourse = (c: AuthClient, data: unknown) => call(c, "POST", "/admin/courses", { data });
export const patchCourse = (c: AuthClient, slug: string, data: unknown) => call(c, "PATCH", `/admin/courses/${enc(slug)}`, { data });
export const listExams = (c: AuthClient) => call(c, "GET", "/admin/exams");
export const patchExam = (c: AuthClient, id: string, data: unknown) => call(c, "PATCH", `/admin/exams/${enc(id)}`, { data });
export const listQuestions = (c: AuthClient, examId: string, q: Query = {}) => call(c, "GET", `/admin/exams/${enc(examId)}/questions`, { query: q });
export const createQuestion = (c: AuthClient, examId: string, data: unknown) => call(c, "POST", `/admin/exams/${enc(examId)}/questions`, { data });
export const patchQuestion = (c: AuthClient, id: string, data: unknown) => call(c, "PATCH", `/admin/questions/${enc(id)}`, { data });
export const deleteQuestion = (c: AuthClient, id: string) => call(c, "DELETE", `/admin/questions/${enc(id)}`);
export const importQuestions = (c: AuthClient, examId: string, file: UploadFile, opts: { dryRun?: boolean; csrf?: boolean } = {}) =>
  call(c, "POST", `/admin/exams/${enc(examId)}/questions/import`, {
    query: opts.dryRun ? { dryRun: 1 } : {},
    multipart: { [QUESTION_CSV_FIELD]: file },
    csrf: opts.csrf,
  });
export const exportQuestions = (c: AuthClient, examId: string) => call(c, "GET", `/admin/exams/${enc(examId)}/questions/export.csv`);
export const listJanseva = (c: AuthClient) => call(c, "GET", "/admin/janseva-services");
export const createJanseva = (c: AuthClient, data: unknown) => call(c, "POST", "/admin/janseva-services", { data });
export const patchJanseva = (c: AuthClient, id: string, data: unknown) => call(c, "PATCH", `/admin/janseva-services/${enc(id)}`, { data });
export const listStampTypes = (c: AuthClient) => call(c, "GET", "/admin/stamp-types");
export const createStampType = (c: AuthClient, data: unknown) => call(c, "POST", "/admin/stamp-types", { data });
export const patchStampType = (c: AuthClient, id: string, data: unknown) => call(c, "PATCH", `/admin/stamp-types/${enc(id)}`, { data });
export const listGallery = (c: AuthClient) => call(c, "GET", "/admin/gallery");
export const uploadGallery = (c: AuthClient, file: UploadFile, fields: Record<string, string>) =>
  call(c, "POST", "/admin/gallery", { multipart: { ...fields, [GALLERY_IMAGE_FIELD]: file } });
export const patchGallery = (c: AuthClient, id: string, data: unknown) => call(c, "PATCH", `/admin/gallery/${enc(id)}`, { data });
export const deleteGallery = (c: AuthClient, id: string) => call(c, "DELETE", `/admin/gallery/${enc(id)}`);
export const getSettings = (c: AuthClient) => call(c, "GET", "/admin/settings");
export const putBank = (c: AuthClient, data: unknown) => call(c, "PUT", "/admin/settings/bank", { data });
export const deleteBank = (c: AuthClient) => call(c, "DELETE", "/admin/settings/bank");
export const putContact = (c: AuthClient, data: unknown) => call(c, "PUT", "/admin/settings/contact", { data });
export const listUsers = (c: AuthClient) => call(c, "GET", "/admin/users");
export const createUser = (c: AuthClient, data: unknown) => call(c, "POST", "/admin/users", { data });
export const patchUser = (c: AuthClient, id: string, data: unknown) => call(c, "PATCH", `/admin/users/${enc(id)}`, { data });
export const deleteUser = (c: AuthClient, id: string) => call(c, "DELETE", `/admin/users/${enc(id)}`);
export const listAuditLogs = (c: AuthClient, q: Query = {}) => call(c, "GET", "/admin/audit-logs", { query: q });
// --- student side
export const myNotifications = (c: AuthClient, q: Query = {}) => call(c, "GET", "/me/notifications", { query: q });
export const markRead = (c: AuthClient, data: unknown, o: { csrf?: boolean } = {}) => call(c, "POST", "/me/notifications/read", { data, csrf: o.csrf });

// --- typed "ok" wrappers
export const statsOk = async (c: AuthClient) => okJson<AdminStatsDto>(await getStats(c), 200, "GET /admin/stats");
export const studentsOk = async (c: AuthClient, q: Query = {}) => okJson<Paginated<AdminStudentRowDto>>(await listStudents(c, q), 200, "GET /admin/students");
export const studentOk = async (c: AuthClient, id: string) => okJson<AdminStudentDetailDto>(await getStudent(c, id), 200, "GET /admin/students/:id");
export const resultsOk = async (c: AuthClient, q: Query = {}) => okJson<Paginated<AdminResultRowDto>>(await listResults(c, q), 200, "GET /admin/results");
export const certificatesOk = async (c: AuthClient, q: Query = {}) =>
  okJson<Paginated<AdminCertificateRowDto>>(await listCertificatesAdmin(c, q), 200, "GET /admin/certificates");
export const enquiriesOk = async (c: AuthClient, q: Query = {}) => okJson<Paginated<AdminEnquiryDto>>(await listEnquiries(c, q), 200, "GET /admin/enquiries");
export const stampOrdersOk = async (c: AuthClient, q: Query = {}) => okJson<Paginated<AdminStampOrderDto>>(await listStampOrders(c, q), 200, "GET /admin/stamp-orders");
export const coursesOk = async (c: AuthClient) => okJson<AdminCourseDto[]>(await listCourses(c), 200, "GET /admin/courses");
export const examsOk = async (c: AuthClient) => okJson<AdminExamDto[]>(await listExams(c), 200, "GET /admin/exams");
export const questionsOk = async (c: AuthClient, examId: string, q: Query = {}) =>
  okJson<Paginated<AdminQuestionDto>>(await listQuestions(c, examId, { limit: 100, ...q }), 200, "GET /admin/exams/:id/questions");
export const settingsOk = async (c: AuthClient) => okJson<AdminSettingsDto>(await getSettings(c), 200, "GET /admin/settings");
export const usersOk = async (c: AuthClient) => okJson<AdminUserDto[]>(await listUsers(c), 200, "GET /admin/users");
export const auditOk = async (c: AuthClient, q: Query = {}) => okJson<Paginated<AuditLogDto>>(await listAuditLogs(c, q), 200, "GET /admin/audit-logs");
export const myNotificationsOk = async (c: AuthClient, q: Query = {}) => okJson<NotificationListDto>(await myNotifications(c, q), 200, "GET /me/notifications");

/* ================================================================ route table (role matrix) */

export interface AdminRoute {
  method: Method;
  /** Path with `:id` / `:slug` placeholders. */
  path: string;
  adminOnly: boolean;
  /** Phase that introduced the route (3–5 are the earlier admin routes, also STAFF + ADMIN). */
  phase: 3 | 4 | 5 | 6;
  /** A VALID body for the route (used with a dummy/malformed id so only the id is wrong). */
  body?: unknown;
  /** Multipart instead of JSON. */
  multipart?: "csv" | "image";
  /** What ADMIN gets with dummy ids / probe bodies (never 403). Default: 404 for id routes, 200 for GET, 422 for writes. */
  adminStatus?: number[];
  /** Never sent as ADMIN in the matrix (DELETE /admin/settings/bank clears data; covered in admin.api.spec.ts). */
  destructive?: boolean;
}

export const hasId = (r: AdminRoute): boolean => /:(id|slug)\b/.test(r.path);
export const routePath = (r: AdminRoute, id = DUMMY_ID): string => r.path.replace(/:id\b/, enc(id)).replace(/:slug\b/, enc(id));
export const routeName = (r: AdminRoute): string => `${r.method} ${r.path}`;
export const isWrite = (r: AdminRoute): boolean => r.method !== "GET";

const VALID_QUESTION = { text: `${QA_TAG} probe question?`, options: ["Alpha", "Beta", "Gamma", "Delta"], correctIndex: 0 };
const WRITE_PROBE = [422, 400];

/** EVERY admin route of the contract (Phase 3–6). Ids are filled in by routePath(). */
export const ADMIN_ROUTES: AdminRoute[] = [
  // Phase 3–5 (STAFF + ADMIN)
  { method: "GET", path: "/admin/admissions", adminOnly: false, phase: 3 },
  { method: "GET", path: "/admin/admissions/:id", adminOnly: false, phase: 3 },
  { method: "POST", path: "/admin/admissions/:id/approve", adminOnly: false, phase: 3, body: {} },
  { method: "POST", path: "/admin/admissions/:id/reject", adminOnly: false, phase: 3, body: { remarks: `${QA_TAG} probe reason` } },
  { method: "POST", path: "/admin/attempts/:id/reset", adminOnly: false, phase: 4, body: {} },
  { method: "POST", path: "/admin/certificates/:id/revoke", adminOnly: false, phase: 5, body: { reason: `${QA_TAG} probe reason` } },
  { method: "POST", path: "/admin/certificates/:id/restore", adminOnly: false, phase: 5, body: {} },
  // Phase 6 operations (STAFF + ADMIN)
  { method: "GET", path: "/admin/stats", adminOnly: false, phase: 6 },
  { method: "GET", path: "/admin/students", adminOnly: false, phase: 6 },
  { method: "GET", path: "/admin/students/:id", adminOnly: false, phase: 6 },
  { method: "POST", path: "/admin/students/:id/unlock", adminOnly: false, phase: 6, body: {} },
  { method: "GET", path: "/admin/results", adminOnly: false, phase: 6 },
  { method: "GET", path: "/admin/certificates", adminOnly: false, phase: 6 },
  { method: "GET", path: "/admin/enquiries", adminOnly: false, phase: 6 },
  { method: "PATCH", path: "/admin/enquiries/:id", adminOnly: false, phase: 6, body: { status: "CONTACTED" } },
  { method: "GET", path: "/admin/stamp-orders", adminOnly: false, phase: 6 },
  { method: "PATCH", path: "/admin/stamp-orders/:id", adminOnly: false, phase: 6, body: { status: "CONFIRMED" } },
  { method: "POST", path: "/admin/notifications", adminOnly: false, phase: 6, adminStatus: WRITE_PROBE },
  { method: "GET", path: "/admin/notifications", adminOnly: false, phase: 6 },
  // Phase 6 ADMIN_ONLY
  { method: "GET", path: "/admin/students/export.csv", adminOnly: true, phase: 6 },
  { method: "GET", path: "/admin/results/export.csv", adminOnly: true, phase: 6 },
  { method: "GET", path: "/admin/courses", adminOnly: true, phase: 6 },
  { method: "POST", path: "/admin/courses", adminOnly: true, phase: 6, adminStatus: WRITE_PROBE },
  { method: "PATCH", path: "/admin/courses/:slug", adminOnly: true, phase: 6, body: { name: `${QA_TAG} probe` } },
  { method: "GET", path: "/admin/exams", adminOnly: true, phase: 6 },
  { method: "PATCH", path: "/admin/exams/:id", adminOnly: true, phase: 6, body: { durationMin: EXAM_RULES.durationMinutes } },
  { method: "GET", path: "/admin/exams/:id/questions", adminOnly: true, phase: 6 },
  { method: "POST", path: "/admin/exams/:id/questions", adminOnly: true, phase: 6, body: VALID_QUESTION },
  { method: "PATCH", path: "/admin/questions/:id", adminOnly: true, phase: 6, body: { text: `${QA_TAG} probe question?` } },
  { method: "DELETE", path: "/admin/questions/:id", adminOnly: true, phase: 6 },
  { method: "POST", path: "/admin/exams/:id/questions/import", adminOnly: true, phase: 6, multipart: "csv" },
  { method: "GET", path: "/admin/exams/:id/questions/export.csv", adminOnly: true, phase: 6 },
  { method: "GET", path: "/admin/janseva-services", adminOnly: true, phase: 6 },
  { method: "POST", path: "/admin/janseva-services", adminOnly: true, phase: 6, adminStatus: WRITE_PROBE },
  { method: "PATCH", path: "/admin/janseva-services/:id", adminOnly: true, phase: 6, body: { description: `${QA_TAG} probe` } },
  { method: "GET", path: "/admin/stamp-types", adminOnly: true, phase: 6 },
  { method: "POST", path: "/admin/stamp-types", adminOnly: true, phase: 6, adminStatus: WRITE_PROBE },
  { method: "PATCH", path: "/admin/stamp-types/:id", adminOnly: true, phase: 6, body: { description: `${QA_TAG} probe` } },
  { method: "GET", path: "/admin/gallery", adminOnly: true, phase: 6 },
  // JSON instead of multipart, no file: 400/415/422, never created.
  { method: "POST", path: "/admin/gallery", adminOnly: true, phase: 6, adminStatus: [400, 415, 422] },
  { method: "PATCH", path: "/admin/gallery/:id", adminOnly: true, phase: 6, body: { caption: `${QA_TAG} probe` } },
  { method: "DELETE", path: "/admin/gallery/:id", adminOnly: true, phase: 6 },
  { method: "GET", path: "/admin/settings", adminOnly: true, phase: 6 },
  { method: "PUT", path: "/admin/settings/bank", adminOnly: true, phase: 6, adminStatus: WRITE_PROBE },
  { method: "DELETE", path: "/admin/settings/bank", adminOnly: true, phase: 6, destructive: true },
  { method: "PUT", path: "/admin/settings/contact", adminOnly: true, phase: 6, adminStatus: WRITE_PROBE },
  { method: "GET", path: "/admin/users", adminOnly: true, phase: 6 },
  { method: "POST", path: "/admin/users", adminOnly: true, phase: 6, adminStatus: WRITE_PROBE },
  { method: "PATCH", path: "/admin/users/:id", adminOnly: true, phase: 6, body: { role: "STAFF" } },
  { method: "DELETE", path: "/admin/users/:id", adminOnly: true, phase: 6 },
  { method: "GET", path: "/admin/audit-logs", adminOnly: true, phase: 6 },
];

/** Expected ADMIN status for the matrix probe (dummy ids / probe bodies). */
export const adminExpected = (r: AdminRoute): number[] => r.adminStatus ?? (hasId(r) ? [404] : r.method === "GET" ? [200] : WRITE_PROBE);

/** Sends route `r` with id `id`. JSON probe body: `r.body` for id routes, `{}` for collection writes. */
export async function probe(c: AuthClient, r: AdminRoute, opts: { id?: string; csrf?: boolean } = {}): Promise<APIResponse> {
  const path = routePath(r, opts.id ?? (r.path.includes(":slug") ? DUMMY_SLUG : DUMMY_ID));
  if (r.multipart === "csv") {
    return call(c, r.method, path, { query: { dryRun: 1 }, multipart: { [QUESTION_CSV_FIELD]: csvFile(questionCsv([qRow("probe")])) }, csrf: opts.csrf });
  }
  if (r.method === "GET") return call(c, "GET", path);
  if (r.method === "DELETE") return call(c, "DELETE", path, { csrf: opts.csrf });
  return call(c, r.method, path, { data: r.body ?? {}, csrf: opts.csrf });
}

/** Same probe on a raw request context (anonymous / forged session). `headers`: e.g. a valid CSRF pair. */
export async function probeRaw(ctx: APIRequestContext, r: AdminRoute, headers: Record<string, string> = {}): Promise<APIResponse> {
  const path = routePath(r, r.path.includes(":slug") ? DUMMY_SLUG : DUMMY_ID);
  if (r.method === "GET") return ctx.get(api(path), { headers });
  if (r.multipart === "csv") {
    return ctx.fetch(`${api(path)}?dryRun=1`, { method: r.method, headers, multipart: { [QUESTION_CSV_FIELD]: csvFile(questionCsv([qRow("probe")])) } });
  }
  return ctx.fetch(api(path), { method: r.method, headers, ...(r.method === "DELETE" ? {} : { data: r.body ?? {} }) });
}

/* ================================================================ assertions */

/** No stack traces, error envelope. */
export async function expectApiError(res: APIResponse, status: number | number[], code?: string): Promise<{ error: { code: string; message: string; fields?: Record<string, string> } }> {
  const text = await res.text();
  const allowed = Array.isArray(status) ? status : [status];
  expect(allowed, `${res.url()} → ${res.status()} ${text.slice(0, 400)}`).toContain(res.status());
  const body = JSON.parse(text);
  if (code) expect(body.error?.code, text).toBe(code);
  expect(typeof body.error?.message, text).toBe("string");
  expect(text).not.toMatch(/at \w+ \(|node_modules|\.ts:\d+/);
  return body;
}

export function expectPaginated<T>(body: Paginated<T>, limit = LIST_DEFAULT_LIMIT, page = 1): void {
  expect(Array.isArray(body.items), JSON.stringify(body).slice(0, 200)).toBe(true);
  expect(body.page).toBe(page);
  expect(body.limit).toBe(limit);
  expect(Number.isInteger(body.total)).toBe(true);
  expect(body.items.length).toBeLessThanOrEqual(limit);
  expect(body.total).toBeGreaterThanOrEqual(body.items.length);
}

export const STAT_KEYS: Record<keyof AdminStatsDto, string[]> = {
  admissions: ["pending", "approved", "completed", "rejected"],
  students: ["total", "newThisMonth"],
  exams: ["inProgress", "finishedThisMonth", "passedThisMonth"],
  certificates: ["pending", "available", "revoked"],
  enquiries: ["new"],
  stampOrders: ["open"],
  content: ["activeCourses", "examsWithoutQuestions"],
};

export function expectStatsShape(s: AdminStatsDto): void {
  for (const [group, fields] of Object.entries(STAT_KEYS)) {
    const g = (s as unknown as Record<string, Record<string, unknown>>)[group];
    expect(g, group).toBeTruthy();
    for (const f of fields) {
      expect(Number.isInteger(g[f]), `${group}.${f} = ${JSON.stringify(g[f])}`).toBe(true);
      expect(g[f] as number, `${group}.${f}`).toBeGreaterThanOrEqual(0);
    }
  }
}

/** Keys that must never appear in any admin response (encrypted/hashed Aadhaar, password and code hashes, tokens). */
export const SECRET_KEY_RE =
  /^(aadhaar|aadhaar_?(enc|encrypted|hash|hmac|full|number|no|digits)|password|password_?hash|pass_?hash|otp|otp_?hash|code_?hash|session_?(token|hash)|token_?hash|csrf_?secret)$/i;

export function secretKeys(value: unknown, path = "$", out: string[] = []): string[] {
  if (Array.isArray(value)) value.forEach((v, i) => secretKeys(v, `${path}[${i}]`, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEY_RE.test(k)) out.push(`${path}.${k}`);
      secretKeys(v, `${path}.${k}`, out);
    }
  }
  return out;
}

/** Body text: no secret keys (also as raw text, e.g. "aadhaarEnc" inside a string), no full Aadhaar. */
export function expectNoSecrets(text: string, where: string, aadhaar?: string): void {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = undefined;
  }
  if (parsed !== undefined) expect(secretKeys(parsed), `${where}: secret keys`).toEqual([]);
  expect(text, `${where}: aadhaarEnc / aadhaarHash in body`).not.toMatch(/aadhaar_?(enc|hash)/i);
  expect(text, `${where}: password hash in body`).not.toMatch(/\$2[aby]\$\d{2}\$|\$argon2/);
  if (aadhaar) {
    expect(text.includes(aadhaar), `${where}: full Aadhaar`).toBe(false);
    expect(text.replace(/[\s-]/g, "").includes(aadhaar), `${where}: full Aadhaar (spaced)`).toBe(false);
  }
}

/** CSV download headers: text/csv, attachment, no-store. */
export function expectCsvHeaders(res: APIResponse, filenameRe = /\.csv/i): void {
  const h = res.headers();
  expect(h["content-type"] ?? "", "content-type").toMatch(/^text\/csv/i);
  expect(h["content-disposition"] ?? "", "content-disposition").toMatch(/^attachment/i);
  expect(h["content-disposition"] ?? "", "content-disposition filename").toMatch(filenameRe);
  expect(h["cache-control"] ?? "", "cache-control").toMatch(/no-store/i);
}

export const UTF8_BOM = "﻿";
export const hasBom = (buf: Buffer): boolean => buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf;

/**
 * Wait for an audit row matching `m`. `action` is the exact action (then the query filters by it) or a RegExp (the
 * newest 100 rows are searched). `entityId` may list several acceptable ids (e.g. a course's id or slug).
 * Returns the row; fails with the newest rows when none matches within the timeout.
 */
export async function expectAudit(
  admin: AuthClient,
  m: { action: string | RegExp; entityId?: string | string[]; actorEmail?: string | null; metaIncludes?: string },
  timeout = 10_000,
): Promise<AuditLogDto> {
  const ids = m.entityId === undefined ? undefined : Array.isArray(m.entityId) ? m.entityId : [m.entityId];
  let last: AuditLogDto[] = [];
  let found: AuditLogDto | undefined;
  await expect
    .poll(
      async () => {
        last = (await auditOk(admin, typeof m.action === "string" ? { action: m.action, limit: 100 } : { limit: 100 })).items;
        found = last.find(
          (r) =>
            (typeof m.action === "string" ? r.action === m.action : m.action.test(r.action)) &&
            (ids === undefined || (r.entityId !== undefined && ids.includes(r.entityId))) &&
            (m.actorEmail === undefined ||
              (m.actorEmail === null ? !r.actorEmail : (r.actorEmail ?? "").toLowerCase() === m.actorEmail.toLowerCase())) &&
            (m.metaIncludes === undefined || JSON.stringify(r.meta ?? {}).includes(m.metaIncludes)),
        );
        return Boolean(found);
      },
      { timeout, message: `audit row ${String(m.action)} ${JSON.stringify({ ...m, action: String(m.action) })} not found` },
    )
    .toBe(true)
    .catch((e: Error) => {
      throw new Error(`${e.message}\nnewest rows: ${JSON.stringify(last.slice(0, 5)).slice(0, 800)}`);
    });
  return found!;
}

/* ================================================================ test data */

export const qaSlug = (tag = "c"): string => `qa-${tag}-${Date.now().toString(36)}-${rand()}`;

export function newCourse(over: Partial<CourseInput> = {}): CourseInput & { slug: string; name: string } {
  const slug = over.slug ?? qaSlug("course");
  return {
    slug,
    name: `QA Course ${slug.slice(-6)}`,
    nameHi: "क्यूए कोर्स",
    category: "BASIC",
    durationMonths: 3,
    fee: 1234,
    description: `${QA_TAG} Course created by the Playwright admin suite. Safe to ignore.`,
    syllabus: ["Introduction", "Practice"],
    popular: false,
    isActive: true,
    sort: 9000,
    ...over,
  } as CourseInput & { slug: string; name: string };
}

export const SAMPLE_BANK: BankDetailsDto = {
  accountName: "Vishal Computers QA",
  bankName: "QA Test Bank",
  accountNo: "000111222333",
  ifsc: "QATB0000123",
  branch: "Seohara",
  upiId: "qa@upi",
};

export function newQuestion(tag = rand()): { text: string; textHi?: string; options: string[]; correctIndex: number } {
  return { text: `${QA_TAG} Question ${tag}?`, textHi: `प्रश्न ${tag}?`, options: [`A ${tag}`, `B ${tag}`, `C ${tag}`, `D ${tag}`], correctIndex: 1 };
}

/** Strong random staff password (createStaffSchema: ≥ 12). Never logged. */
export const staffPassword = (): string => `QaStaff-${rand()}${rand()}-${Math.floor(Math.random() * 90 + 10)}Z`;
export const staffEmail = (): string => `qa-staff-${Date.now().toString(36)}${rand()}@example.test`;

/* ================================================================ CSV */

/** One CSV cell, quoted when needed (RFC 4180). */
export const csvCell = (v: string): string => (/[",\r\n]|^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export const toCsv = (rows: string[][], opts: { bom?: boolean; eol?: string } = {}): string =>
  (opts.bom ? UTF8_BOM : "") + rows.map((r) => r.map(csvCell).join(",")).join(opts.eol ?? "\r\n") + (opts.eol ?? "\r\n");

/** RFC 4180 parser (quoted fields, "" escapes, CR/LF/CRLF inside quotes). Strips a leading BOM. */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

export interface QRow {
  text: string;
  text_hi?: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  /** A-D */
  correct: string;
}

export const qRow = (tag: string, over: Partial<QRow> = {}): QRow => ({
  text: `${QA_TAG} CSV question ${tag}?`,
  text_hi: `सीएसवी प्रश्न ${tag}?`,
  option_a: `Opt A ${tag}`,
  option_b: `Opt B ${tag}`,
  option_c: `Opt C ${tag}`,
  option_d: `Opt D ${tag}`,
  correct: "B",
  ...over,
});

/** Header (QUESTION_CSV_COLUMNS) + rows. */
export function questionCsv(rows: QRow[], opts: { bom?: boolean; header?: boolean; eol?: string } = {}): string {
  const header = opts.header === false ? [] : [[...QUESTION_CSV_COLUMNS]];
  const data = rows.map((r) => QUESTION_CSV_COLUMNS.map((c) => (r as unknown as Record<string, string | undefined>)[c] ?? ""));
  return toCsv([...header, ...data], opts);
}
export const csvFile = (text: string, name = "questions.csv", mimeType = "text/csv"): UploadFile => ({ name, mimeType, buffer: Buffer.from(text, "utf8") });
export const letterIndex = (l: string): number => "ABCD".indexOf(l.trim().toUpperCase());

/* ================================================================ fixtures */

export interface StaffUser {
  user: AdminUserDto;
  email: string;
  password: string;
  client: AuthClient;
  ctx: APIRequestContext;
}

/** QA admin creates a STAFF/ADMIN user (random email + password), then logs it in on its own API_URL context. */
export async function createStaffUser(playwright: Playwright, admin: AuthClient, role: "STAFF" | "ADMIN" = "STAFF"): Promise<StaffUser> {
  const email = staffEmail();
  const password = staffPassword();
  const user = await okJson<AdminUserDto>(await createUser(admin, { email, role, password }), 201, "POST /admin/users");
  const ctx = await playwright.request.newContext();
  const client = new AuthClient(ctx, API_URL);
  const login = await client.login(email, password);
  if (login.status() !== 200) {
    await ctx.dispose();
    throw new Error(`new ${role} user cannot log in: ${login.status()} ${(await login.text()).slice(0, 200)}`);
  }
  return { user, email, password, client, ctx };
}

/** Delete the user (ignores 404) and dispose its context. */
export async function removeStaffUser(admin: AuthClient, s: StaffUser): Promise<void> {
  try {
    const res = await deleteUser(admin, s.user.id);
    if (![200, 404].includes(res.status())) console.warn(`[phase6] could not delete ${s.email}: ${res.status()}`);
  } finally {
    await s.ctx.dispose();
  }
}

/**
 * Phase 4 fixtures (admin worker, student, studentClient, adminPage, apiStudent, examStudent) +
 *  - `staff` (worker): a STAFF account created by the QA admin, logged in on its own API_URL context, deleted after.
 *  - `matrixStudent` (worker): one verified student on its own API_URL context, for the role matrix.
 *  - `staffPage`: a browser page (project device emulation) logged in as that staff user via WEB_URL/api.
 * Need ALLOW_WRITES and HAS_ADMIN (gate the describe).
 */
export const test = phase4Test.extend<{ staffPage: Page }, { staff: StaffUser; matrixStudent: ApiStudent }>({
  staff: [
    async ({ playwright, admin }, use) => {
      if (!ALLOW_WRITES || !HAS_ADMIN) throw new Error("the staff fixture needs ALLOW_WRITES=1 and QA_ADMIN_*");
      const s = await createStaffUser(playwright, admin, "STAFF");
      await use(s);
      await removeStaffUser(admin, s);
    },
    { scope: "worker" },
  ],
  matrixStudent: [
    async ({ playwright }, use) => {
      const mail = await playwright.request.newContext();
      const s = await newApiStudent(playwright, mail, "p6-matrix");
      await use(s);
      await s.ctx.dispose();
      await mail.dispose();
    },
    { scope: "worker" },
  ],
  staffPage: async ({ browser, contextOptions, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, locale, timezoneId, baseURL, staff }, use) => {
    const ctx = await browser.newContext({ ...contextOptions, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, locale, timezoneId, baseURL, reducedMotion: "reduce" });
    const res = await new AuthClient(ctx.request, WEB_URL).login(staff.email, staff.password);
    if (res.status() !== 200) throw new Error(`staff login via WEB_URL → ${res.status()}`);
    const page = await ctx.newPage();
    await use(page);
    await ctx.close();
  },
});
export { expect };

/** The QA admin's own MeDto (GET /auth/me). */
export const meOk = async (c: AuthClient): Promise<MeDto> => okJson<MeDto>(await c.me(), 200, "GET /auth/me");
export const QA_ADMIN = QA_ADMIN_EMAIL;

/* ================================================================ mock data (UI tests) */

const iso = (minsAgo = 0): string => new Date(Date.now() - minsAgo * 60_000).toISOString();
export const MOCK_STUDENT_ID = "0190a0a0-6666-7000-8000-000000000101";
export const MOCK_EXAM_ID = "0190a0a0-6666-7000-8000-000000000201";
export const MOCK_ME_ID = "qa-mock-admin";

export function mockStats(over: Partial<AdminStatsDto> = {}): AdminStatsDto {
  return {
    admissions: { pending: 7, approved: 23, completed: 9, rejected: 2 },
    students: { total: 61, newThisMonth: 4 },
    exams: { inProgress: 1, finishedThisMonth: 12, passedThisMonth: 10 },
    certificates: { pending: 5, available: 31, revoked: 1 },
    enquiries: { new: 11 },
    stampOrders: { open: 3 },
    content: { activeCourses: 13, examsWithoutQuestions: 2 },
    ...over,
  };
}

/** stat-card data-key → where its link must go (pathname + required query params). */
export const STAT_LINKS: { key: string; value: (s: AdminStatsDto) => number; path: string; query: Record<string, string> }[] = [
  { key: "admissions.pending", value: (s) => s.admissions.pending, path: "/admin/admissions", query: { status: "PENDING" } },
  { key: "enquiries.new", value: (s) => s.enquiries.new, path: "/admin/enquiries", query: { status: "NEW" } },
  { key: "certificates.pending", value: (s) => s.certificates.pending, path: "/admin/certificates", query: { status: "PENDING" } },
  { key: "stampOrders.open", value: (s) => s.stampOrders.open, path: "/admin/stamp-orders", query: {} },
];

export function mockStudents(n: number): AdminStudentDetailDto[] {
  return Array.from({ length: n }, (_, i) => {
    const k = String(i + 1).padStart(3, "0");
    return {
      id: i === 0 ? MOCK_STUDENT_ID : `0190a0a0-6666-7000-8000-000000001${k}`,
      regNo: i === 0 ? MOCK_REG_NO : `VCS26-000${k}`,
      fullName: `Qamock Student ${k}`,
      email: `qa+mock-${k}@example.test`,
      mobile: `98765${String(10000 + i).slice(-5)}`,
      district: "Bijnor",
      createdAt: iso(i * 60),
      admissions: i % 3,
      locked: i === 0,
      fatherName: "Qa Father",
      dob: "2004-05-17",
      gender: "MALE",
      address: `${QA_TAG} Main Road, Seohara`,
      state: "Uttar Pradesh",
      pincode: "246746",
      aadhaarMasked: "XXXX XXXX 4321",
      emailVerifiedAt: iso(i * 60),
      admissionsList: [],
      results: [],
      certificates: [],
    };
  });
}

export function mockEnquiries(): AdminEnquiryDto[] {
  const subjects = ["Computer Education / Courses", "Janseva Kendra Services", "Custom Stamp / Mohar", "Other Enquiry"] as const;
  return (["NEW", "NEW", "CONTACTED", "CLOSED"] as const).map((status, i) => ({
    id: `0190a0a0-6666-7000-8000-00000000030${i}`,
    name: `Qamock Enquirer ${i + 1}`,
    phone: `987650000${i}`,
    email: `qa+enq${i}@example.test`,
    subject: subjects[i],
    message: `${QA_TAG} enquiry ${i + 1}`,
    status,
    createdAt: iso(i * 30),
    updatedAt: iso(i * 30),
  }));
}

export function mockStampOrder(status: StampOrderStatus, i = 0): AdminStampOrderDto {
  return {
    id: `0190a0a0-6666-7000-8000-00000000040${i}`,
    orderNo: `VCS/STM/2026/${String(9000 + i)}`,
    customerName: `Qamock Customer ${i + 1}`,
    mobile: "9876543210",
    stampType: STAMP_TYPES[0].name,
    size: STAMP_TYPES[0].size,
    quantity: 1,
    requiredText: `${QA_TAG} TEXT ${i}`,
    address: "Seohara",
    status,
    ...(status !== "NEW" ? { price: 300 } : {}),
    createdAt: iso(i * 20),
    updatedAt: iso(i * 20),
  };
}

export function mockCourses(): AdminCourseDto[] {
  return COURSES.slice(0, 4).map((c, i) => ({
    ...c,
    id: `0190a0a0-6666-7000-8000-00000000050${i}`,
    isActive: i !== 3,
    sort: i,
    examId: i === 0 ? MOCK_EXAM_ID : `0190a0a0-6666-7000-8000-00000000060${i}`,
    admissions: 3 - Math.min(i, 3),
  }));
}

export function mockExams(courses: AdminCourseDto[]): AdminExamDto[] {
  return courses.map((c, i) => ({
    id: c.examId!,
    courseSlug: c.slug,
    courseName: c.name,
    courseActive: c.isActive,
    durationMin: EXAM_RULES.durationMinutes,
    questionCount: 20,
    passPercent: EXAM_RULES.passPercent,
    isActive: true,
    activeQuestions: i === 1 ? 0 : 25,
    totalQuestions: i === 1 ? 0 : 27,
    attempts: i * 2,
  }));
}

export function mockQuestions(examId = MOCK_EXAM_ID, n = 3): AdminQuestionDto[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `0190a0a0-6666-7000-8000-00000000070${i}`,
    examId,
    text: `Qamock question ${i + 1}?`,
    options: ["One", "Two", "Three", "Four"].map((o) => `${o} ${i + 1}`),
    correctIndex: i % 4,
    isActive: i !== 2,
    used: i === 0 ? 4 : 0,
    createdAt: iso(100 + i),
    updatedAt: iso(100 + i),
  }));
}

export function mockJanseva(): AdminJansevaServiceDto[] {
  return JANSEVA_GROUPS.slice(0, 2).flatMap((g, gi) =>
    g.services.slice(0, 2).map((sv, si) => ({
      id: `0190a0a0-6666-7000-8000-0000000008${gi}${si}`,
      slug: sv.slug,
      group: g.key,
      groupName: g.name,
      groupNameHi: g.nameHi,
      name: sv.name,
      description: sv.description,
      sort: si,
      isActive: !(gi === 1 && si === 1),
    })),
  );
}

export function mockStampTypes(): AdminStampTypeDto[] {
  return STAMP_TYPES.slice(0, 3).map((s, i) => ({ id: `0190a0a0-6666-7000-8000-00000000090${i}`, name: s.name, size: s.size, price: s.price, description: s.description, sort: i, isActive: i !== 2 }));
}

export function mockGallery(): AdminGalleryImageDto[] {
  // A data: URL keeps the mocked page offline (no image request to the API).
  const url = `data:image/png;base64,${TINY_PNG.toString("base64")}`;
  return [0, 1].map((i) => ({ id: `0190a0a0-6666-7000-8000-00000000100${i}`, url, caption: `Qamock gallery ${i + 1}`, sort: i, createdAt: iso(i) }));
}

export const MOCK_CONTACT: ContactSettingsDto = {
  phones: ["9876543210", "9876501234"],
  whatsapp: "9876543210",
  address: { line1: "Main Road", town: "Seohara", district: "Bijnor", state: "Uttar Pradesh", country: "India", pincode: "246746" },
  hours: { short: "Mon–Sat 9–6", long: "Monday to Saturday, 9 am to 6 pm" },
};

export function mockUsers(): AdminUserDto[] {
  return [
    { id: MOCK_ME_ID, email: "qa+mock-admin@example.test", role: "ADMIN", createdAt: iso(10_000), lastLoginAt: iso(1), locked: false, isMe: true },
    { id: "0190a0a0-6666-7000-8000-000000001101", email: "qa+mock-staff@example.test", role: "STAFF", createdAt: iso(5_000), locked: false, isMe: false },
  ];
}

export function mockAudit(n = 3): AuditLogDto[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `0190a0a0-6666-7000-8000-00000000120${i}`,
    action: ["course.update", "enquiry.update", "notification.send"][i % 3],
    entity: ["course", "enquiry", "notification"][i % 3],
    entityId: `e-${i}`,
    actorEmail: "qa+mock-admin@example.test",
    meta: { field: "name" },
    createdAt: iso(i * 5),
  }));
}

export function mockMyNotifications(unread = 2, read = 1): NotificationDto[] {
  return [
    ...Array.from({ length: unread }, (_, i) => ({ id: `0190a0a0-6666-7000-8000-00000000130${i}`, title: `Qamock unread ${i + 1}`, body: "Please read me.", createdAt: iso(i) })),
    ...Array.from({ length: read }, (_, i) => ({
      id: `0190a0a0-6666-7000-8000-00000000140${i}`,
      title: `Qamock read ${i + 1}`,
      body: "Already read.",
      createdAt: iso(100 + i),
      readAt: iso(50),
    })),
  ];
}

export function mockResults(n = 3): AdminResultRowDto[] {
  return Array.from({ length: n }, (_, i) => {
    const c = COURSES[i % COURSES.length];
    const score = [18, 5, 12][i % 3];
    return {
      attemptId: `0190a0a0-6666-7000-8000-00000000150${i}`,
      admissionId: `0190a0a0-6666-7000-8000-00000000160${i}`,
      admissionNo: `VCS/ADM/2026/${9100 + i}`,
      studentId: MOCK_STUDENT_ID,
      regNo: MOCK_REG_NO,
      studentName: "Qamock Student 001",
      courseSlug: c.slug,
      courseName: c.name,
      score,
      total: 20,
      percent: (score / 20) * 100,
      grade: score >= 16 ? "A" : score >= 8 ? "C" : "F",
      passed: score >= 8,
      passPercent: 40,
      status: "SUBMITTED",
      submittedAt: iso(i * 60),
    };
  });
}

export function mockCertificateRows(): AdminCertificateRowDto[] {
  return (["PENDING", "AVAILABLE", "REVOKED"] as const).map((status, i) => ({
    id: `0190a0a0-6666-7000-8000-00000000170${i}`,
    certNo: `VCS-2026-QAMK2${i + 3}`.slice(0, 15),
    courseSlug: COURSES[i].slug,
    courseName: COURSES[i].name,
    grade: "A",
    marks: "17/20",
    percent: 85,
    resultAt: iso(10_000),
    availableAt: iso(status === "PENDING" ? -1_000 : 1_000),
    status,
    available: status === "AVAILABLE",
    ...(status === "REVOKED" ? { revokedAt: iso(10), revokeReason: "QA reason" } : {}),
    studentId: MOCK_STUDENT_ID,
    regNo: MOCK_REG_NO,
    studentName: "Qamock Student 001",
  }));
}

/* ================================================================ stateful admin API mock */

export const ADMIN_ONLY_API_RE =
  /^\/admin\/(courses|exams|questions|janseva-services|stamp-types|gallery|settings|users|audit-logs)(\/|$)|^\/admin\/(students|results)\/export\.csv$/;

export interface SeenRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
  raw: string;
}

export interface AdminMock {
  role: Role;
  stats: AdminStatsDto;
  students: AdminStudentDetailDto[];
  results: AdminResultRowDto[];
  certificates: AdminCertificateRowDto[];
  enquiries: AdminEnquiryDto[];
  stampOrders: AdminStampOrderDto[];
  sent: AdminNotificationRowDto[];
  courses: AdminCourseDto[];
  exams: AdminExamDto[];
  questions: AdminQuestionDto[];
  janseva: AdminJansevaServiceDto[];
  stampTypes: AdminStampTypeDto[];
  gallery: AdminGalleryImageDto[];
  settings: AdminSettingsDto;
  users: AdminUserDto[];
  audit: AuditLogDto[];
  myNotifications: NotificationDto[];
  /** Answer to POST …/questions/import (dry run and commit). Default: 3 rows added. */
  importAnswer?: (dryRun: boolean) => { status: number; body: unknown };
  /** Every /api/v1 request the mock answered (GET included). */
  seen: SeenRequest[];
}

export type AdminMockOptions = Partial<Omit<AdminMock, "seen">>;

export function defaultAdminMock(opts: AdminMockOptions = {}): AdminMock {
  const courses = opts.courses ?? mockCourses();
  return {
    role: opts.role ?? "ADMIN",
    stats: opts.stats ?? mockStats(),
    students: opts.students ?? mockStudents(3),
    results: opts.results ?? mockResults(),
    certificates: opts.certificates ?? mockCertificateRows(),
    enquiries: opts.enquiries ?? mockEnquiries(),
    stampOrders: opts.stampOrders ?? [mockStampOrder("NEW", 0), mockStampOrder("READY", 1), mockStampOrder("DELIVERED", 2)],
    sent: opts.sent ?? [{ title: "Welcome", body: "Hello all", audience: "ALL", recipients: 61, sentAt: iso(60) }],
    courses,
    exams: opts.exams ?? mockExams(courses),
    questions: opts.questions ?? mockQuestions(),
    janseva: opts.janseva ?? mockJanseva(),
    stampTypes: opts.stampTypes ?? mockStampTypes(),
    gallery: opts.gallery ?? mockGallery(),
    settings: opts.settings ?? { contact: MOCK_CONTACT, bank: { ...SAMPLE_BANK }, updatedAt: { contact: iso(1000), bank: iso(1000) } },
    users: opts.users ?? mockUsers(),
    audit: opts.audit ?? mockAudit(),
    myNotifications: opts.myNotifications ?? mockMyNotifications(),
    importAnswer: opts.importAnswer,
    seen: [],
  };
}

const fulfillJson = (route: Route, status: number, body: unknown) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
const err = (code: string, message: string, fields?: Record<string, string>) => ({ error: { code, message, ...(fields ? { fields } : {}) } });

function zodFields(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const k = i.path.map(String).join(".") || "_";
    out[k] ??= i.message;
  }
  return out;
}

function page<T>(items: T[], query: Record<string, string>, filter?: (x: T) => boolean): Paginated<T> {
  const q = (query.q ?? "").trim().toLowerCase();
  let list = filter ? items.filter(filter) : items;
  if (q) list = list.filter((x) => JSON.stringify(x).toLowerCase().includes(q));
  const p = Math.max(1, Number(query.page ?? 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit ?? LIST_DEFAULT_LIMIT) || LIST_DEFAULT_LIMIT));
  return { items: list.slice((p - 1) * limit, p * limit), page: p, limit, total: list.length };
}

const MOCK_CSV = (cols: string[], rows: string[][]) => UTF8_BOM + toCsv([cols, ...rows]);

/**
 * Stateful page.route() mock of every Phase 6 endpoint (+ /me/notifications, /me/dashboard unread count).
 * Role rules: STUDENT → 403 on /admin/*, STAFF → 403 on ADMIN_ONLY_API_RE. Writes validated with the shared schemas
 * (422 with fields), stamp-order flow (409), user self rules (409). Register AFTER blockApiWrites() and mockPortal().
 */
export async function mockAdmin(p: Page, opts: AdminMockOptions = {}): Promise<AdminMock> {
  const s = defaultAdminMock(opts);
  await p.route("**/api/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) : url.pathname;
    const method = req.method();
    const query = Object.fromEntries(url.searchParams.entries());
    const raw = req.postData() ?? "";
    let body: unknown = null;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      body = null;
    }
    const handled = (): void => {
      s.seen.push({ method, path, query, body, raw });
    };
    const isStaff = s.role === "ADMIN" || s.role === "STAFF";

    // ---- student side
    if (path === "/me/notifications" && method === "GET") {
      handled();
      const pg = page(s.myNotifications, query);
      return fulfillJson(route, 200, { ...pg, unread: s.myNotifications.filter((n) => !n.readAt).length } satisfies NotificationListDto);
    }
    if (path === "/me/notifications/read" && method === "POST") {
      handled();
      const parsed = markNotificationsReadSchema.safeParse(body);
      if (!parsed.success) return fulfillJson(route, 422, err("VALIDATION_FAILED", "Send ids or all: true"));
      for (const n of s.myNotifications) if (parsed.data.all || parsed.data.ids?.includes(n.id)) n.readAt ??= new Date().toISOString();
      return fulfillJson(route, 200, { ok: true });
    }
    if (path === "/me/dashboard" && method === "GET" && s.role === "STUDENT") {
      handled();
      return fulfillJson(route, 200, { ...fakeDashboard(), unreadNotifications: s.myNotifications.filter((n) => !n.readAt).length });
    }

    if (!path.startsWith("/admin/")) return route.fallback();
    if (path.startsWith("/admin/admissions")) return route.fallback(); // mockPortal answers these
    if (!isStaff) {
      handled();
      return fulfillJson(route, 403, err("FORBIDDEN", "You do not have access to this page."));
    }
    if (s.role === "STAFF" && ADMIN_ONLY_API_RE.test(path)) {
      handled();
      return fulfillJson(route, 403, err("FORBIDDEN", "Only an administrator can do this."));
    }
    handled();
    const notFound = () => fulfillJson(route, 404, err("NOT_FOUND", "Not found"));
    const invalid = (fields: Record<string, string>) => fulfillJson(route, 422, err("VALIDATION_FAILED", Object.values(fields)[0] ?? "Invalid", fields));
    const id = (re: RegExp) => {
      const m = path.match(re);
      return m ? decodeURIComponent(m[1]) : undefined;
    };
    let m: string | undefined;

    // ---- operations
    if (path === "/admin/stats" && method === "GET") return fulfillJson(route, 200, s.stats);
    if (path === "/admin/students/export.csv") {
      return route.fulfill({
        status: 200,
        headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="students.csv"', "cache-control": "no-store" },
        body: MOCK_CSV(["regNo", "fullName"], s.students.map((x) => [x.regNo, x.fullName])),
      });
    }
    if (path === "/admin/results/export.csv") {
      return route.fulfill({
        status: 200,
        headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="results.csv"', "cache-control": "no-store" },
        body: MOCK_CSV(["regNo", "courseName", "percent"], s.results.map((x) => [x.regNo, x.courseName, String(x.percent)])),
      });
    }
    if (path === "/admin/students" && method === "GET") {
      const rows = s.students.map(({ fatherName: _f, motherName: _m, dob: _d, gender: _g, address: _a, state: _s, pincode: _p, aadhaarMasked: _x, photoUrl: _ph, emailVerifiedAt: _e, admissionsList: _l, results: _r, certificates: _c, ...row }) => row);
      return fulfillJson(route, 200, page(rows, query));
    }
    if ((m = id(/^\/admin\/students\/([^/]+)\/unlock$/)) && method === "POST") {
      const st = s.students.find((x) => x.id === m);
      if (!st) return notFound();
      st.locked = false;
      return fulfillJson(route, 200, { ok: true });
    }
    if ((m = id(/^\/admin\/students\/([^/]+)$/)) && method === "GET") {
      const st = s.students.find((x) => x.id === m);
      return st ? fulfillJson(route, 200, st) : notFound();
    }
    if (path === "/admin/results" && method === "GET") {
      return fulfillJson(
        route,
        200,
        page(s.results, query, (r) => (!query.passed || String(r.passed) === query.passed) && (!query.status || r.status === query.status) && (!query.courseSlug || r.courseSlug === query.courseSlug)),
      );
    }
    if (path === "/admin/certificates" && method === "GET") return fulfillJson(route, 200, page(s.certificates, query, (c) => !query.status || c.status === query.status));
    if (path === "/admin/enquiries" && method === "GET") return fulfillJson(route, 200, page(s.enquiries, query, (e) => !query.status || e.status === query.status));
    if ((m = id(/^\/admin\/enquiries\/([^/]+)$/)) && method === "PATCH") {
      const e = s.enquiries.find((x) => x.id === m);
      if (!e) return notFound();
      const st = (body as { status?: string } | null)?.status;
      if (!st || !["NEW", "CONTACTED", "CLOSED"].includes(st)) return invalid({ status: "Invalid status" });
      Object.assign(e, { status: st, updatedAt: new Date().toISOString() });
      return fulfillJson(route, 200, e);
    }
    if (path === "/admin/stamp-orders" && method === "GET") return fulfillJson(route, 200, page(s.stampOrders, query, (o) => !query.status || o.status === query.status));
    if ((m = id(/^\/admin\/stamp-orders\/([^/]+)$/)) && method === "PATCH") {
      const o = s.stampOrders.find((x) => x.id === m);
      if (!o) return notFound();
      const b = (body ?? {}) as { status?: StampOrderStatus; price?: number | null };
      if (b.status && b.status !== o.status && !STAMP_ORDER_FLOW[o.status].includes(b.status)) {
        return fulfillJson(route, 409, err("CONFLICT", `An order that is ${o.status} cannot become ${b.status}.`));
      }
      if (b.status) o.status = b.status;
      if (b.price !== undefined) o.price = b.price ?? undefined;
      o.updatedAt = new Date().toISOString();
      return fulfillJson(route, 200, o);
    }
    if (path === "/admin/notifications" && method === "GET") return fulfillJson(route, 200, page(s.sent, query));
    if (path === "/admin/notifications" && method === "POST") {
      const parsed = sendNotificationSchema.safeParse(body);
      if (!parsed.success) return invalid(zodFields(parsed.error.issues));
      const recipients = parsed.data.audience === "ALL" ? s.stats.students.total : 1;
      s.sent.unshift({ title: parsed.data.title, body: parsed.data.body, audience: parsed.data.audience, regNo: parsed.data.regNo, recipients, sentAt: new Date().toISOString() });
      return fulfillJson(route, 201, { sent: recipients });
    }

    // ---- content
    if (path === "/admin/courses" && method === "GET") return fulfillJson(route, 200, s.courses);
    if (path === "/admin/courses" && method === "POST") {
      const parsed = courseSchema.safeParse(body);
      if (!parsed.success) return invalid(zodFields(parsed.error.issues));
      if (s.courses.some((c) => c.slug === parsed.data.slug)) return fulfillJson(route, 409, err("CONFLICT", "A course with this slug already exists."));
      const c: AdminCourseDto = { ...parsed.data, id: `qa-new-${parsed.data.slug}`, examId: `qa-exam-${parsed.data.slug}`, admissions: 0 };
      s.courses.push(c);
      return fulfillJson(route, 201, c);
    }
    if ((m = id(/^\/admin\/courses\/([^/]+)$/)) && method === "PATCH") {
      const c = s.courses.find((x) => x.slug === m);
      if (!c) return notFound();
      const parsed = courseUpdateSchema.safeParse(body);
      if (!parsed.success) return invalid(zodFields(parsed.error.issues));
      Object.assign(c, parsed.data);
      return fulfillJson(route, 200, c);
    }
    if (path === "/admin/exams" && method === "GET") return fulfillJson(route, 200, s.exams);
    if ((m = id(/^\/admin\/exams\/([^/]+)$/)) && method === "PATCH") {
      const e = s.exams.find((x) => x.id === m);
      if (!e) return notFound();
      const parsed = examSettingsSchema.safeParse(body);
      if (!parsed.success) return invalid(zodFields(parsed.error.issues));
      Object.assign(e, parsed.data);
      return fulfillJson(route, 200, e);
    }
    if ((m = id(/^\/admin\/exams\/([^/]+)\/questions\/export\.csv$/))) {
      const rows = s.questions.filter((q) => q.examId === m).map((q) => [q.text, q.textHi ?? "", ...q.options, "ABCD"[q.correctIndex]]);
      return route.fulfill({
        status: 200,
        headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="questions.csv"', "cache-control": "no-store" },
        body: MOCK_CSV([...QUESTION_CSV_COLUMNS], rows),
      });
    }
    if ((m = id(/^\/admin\/exams\/([^/]+)\/questions\/import$/)) && method === "POST") {
      const dryRun = query.dryRun === "1" || query.dryRun === "true";
      const a = s.importAnswer?.(dryRun) ?? {
        status: dryRun ? 200 : 201,
        body: {
          dryRun,
          rows: 3,
          added: 3,
          skippedDuplicates: 0,
          preview: [0, 1, 2].map((i) => ({ text: `Imported question ${i + 1}?`, options: ["A", "B", "C", "D"].map((x) => `${x}${i}`), correctIndex: 1 })),
        } satisfies QuestionImportResultDto,
      };
      return fulfillJson(route, a.status, a.body);
    }
    if ((m = id(/^\/admin\/exams\/([^/]+)\/questions$/))) {
      if (!s.exams.some((e) => e.id === m)) return notFound();
      if (method === "GET") {
        const exam = m;
        return fulfillJson(route, 200, page(s.questions, query, (q) => q.examId === exam && (!query.active || String(q.isActive) === query.active)));
      }
      if (method === "POST") {
        const parsed = questionSchema.safeParse(body);
        if (!parsed.success) return invalid(zodFields(parsed.error.issues));
        const q: AdminQuestionDto = { ...parsed.data, id: `qa-q-${s.questions.length + 1}`, examId: m, used: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
        s.questions.unshift(q);
        return fulfillJson(route, 201, q);
      }
    }
    if ((m = id(/^\/admin\/questions\/([^/]+)$/))) {
      const q = s.questions.find((x) => x.id === m);
      if (!q) return notFound();
      if (method === "PATCH") {
        const parsed = questionUpdateSchema.safeParse(body);
        if (!parsed.success) return invalid(zodFields(parsed.error.issues));
        Object.assign(q, parsed.data);
        return fulfillJson(route, 200, q);
      }
      if (method === "DELETE") {
        if (q.used > 0) return fulfillJson(route, 409, err("CONFLICT", "This question has been used in an exam; switch it off instead."));
        s.questions.splice(s.questions.indexOf(q), 1);
        return fulfillJson(route, 200, { ok: true });
      }
    }
    if (path === "/admin/janseva-services" && method === "GET") return fulfillJson(route, 200, s.janseva);
    if ((m = id(/^\/admin\/janseva-services\/([^/]+)$/)) && method === "PATCH") {
      const j = s.janseva.find((x) => x.id === m);
      if (!j) return notFound();
      Object.assign(j, body ?? {});
      return fulfillJson(route, 200, j);
    }
    if (path === "/admin/stamp-types" && method === "GET") return fulfillJson(route, 200, s.stampTypes);
    if ((m = id(/^\/admin\/stamp-types\/([^/]+)$/)) && method === "PATCH") {
      const t = s.stampTypes.find((x) => x.id === m);
      if (!t) return notFound();
      Object.assign(t, body ?? {});
      return fulfillJson(route, 200, t);
    }
    if (path === "/admin/gallery" && method === "GET") return fulfillJson(route, 200, s.gallery);
    if ((m = id(/^\/admin\/gallery\/([^/]+)$/))) {
      const g = s.gallery.find((x) => x.id === m);
      if (!g) return notFound();
      if (method === "DELETE") {
        s.gallery.splice(s.gallery.indexOf(g), 1);
        return fulfillJson(route, 200, { ok: true });
      }
      if (method === "PATCH") {
        Object.assign(g, body ?? {});
        return fulfillJson(route, 200, g);
      }
    }
    if (path === "/admin/settings" && method === "GET") return fulfillJson(route, 200, s.settings);
    if (path === "/admin/settings/bank") {
      if (method === "PUT") {
        const parsed = bankDetailsSchema.safeParse(body);
        if (!parsed.success) return invalid(zodFields(parsed.error.issues));
        s.settings.bank = parsed.data;
        return fulfillJson(route, 200, s.settings);
      }
      if (method === "DELETE") {
        delete s.settings.bank;
        return fulfillJson(route, 200, s.settings);
      }
    }
    if (path === "/admin/settings/contact" && method === "PUT") {
      const parsed = contactSettingsSchema.safeParse(body);
      if (!parsed.success) return invalid(zodFields(parsed.error.issues));
      s.settings.contact = parsed.data as ContactSettingsDto;
      return fulfillJson(route, 200, s.settings);
    }
    if (path === "/admin/users" && method === "GET") return fulfillJson(route, 200, s.users);
    if (path === "/admin/users" && method === "POST") {
      const parsed = createStaffSchema.safeParse(body);
      if (!parsed.success) return invalid(zodFields(parsed.error.issues));
      if (s.users.some((u) => u.email === parsed.data.email)) return fulfillJson(route, 409, err("CONFLICT", "This email is already used."));
      const u: AdminUserDto = { id: `qa-user-${s.users.length + 1}`, email: parsed.data.email, role: parsed.data.role, createdAt: new Date().toISOString(), locked: false, isMe: false };
      s.users.push(u);
      return fulfillJson(route, 201, u);
    }
    if ((m = id(/^\/admin\/users\/([^/]+)$/))) {
      const u = s.users.find((x) => x.id === m);
      if (!u) return notFound();
      if (u.isMe && (method === "DELETE" || (method === "PATCH" && (body as { role?: string } | null)?.role))) {
        return fulfillJson(route, 409, err("CONFLICT", "You cannot change your own role or delete yourself."));
      }
      if (method === "PATCH") {
        const parsed = updateStaffSchema.safeParse(body);
        if (!parsed.success) return invalid(zodFields(parsed.error.issues));
        if (parsed.data.role) u.role = parsed.data.role;
        return fulfillJson(route, 200, u);
      }
      if (method === "DELETE") {
        s.users.splice(s.users.indexOf(u), 1);
        return fulfillJson(route, 200, { ok: true });
      }
    }
    if (path === "/admin/audit-logs" && method === "GET") {
      return fulfillJson(route, 200, page(s.audit, { ...query, limit: query.limit ?? "50" }, (a) => (!query.action || a.action === query.action) && (!query.entity || a.entity === query.entity)));
    }
    s.seen.pop();
    return route.fallback();
  });
  return s;
}

/** Writes the mock saw (method + path), optionally filtered. */
export const writesSeen = (s: AdminMock, method?: string, pathRe?: RegExp): SeenRequest[] =>
  s.seen.filter((r) => r.method !== "GET" && (!method || r.method === method) && (!pathRe || pathRe.test(r.path)));
export const getsSeen = (s: AdminMock, pathRe: RegExp): SeenRequest[] => s.seen.filter((r) => r.method === "GET" && pathRe.test(r.path));

/* ================================================================ UI locators (align with apps/web HERE only) */

export const TID = {
  // A: operations
  stats: "admin-stats",
  statCard: "stat-card",
  table: "data-table",
  pagination: "pagination",
  search: "search-box",
  statusFilter: "status-filter",
  csvDownload: "csv-download",
  adminOnly: "admin-only-panel",
  studentRow: "student-row",
  unlock: "unlock-account",
  resultRow: "result-row",
  certificateRow: "certificate-row",
  enquiryRow: "enquiry-row",
  stampOrderRow: "stamp-order-row",
  orderAction: "order-status-action",
  notificationForm: "notification-form",
  notificationHistory: "notification-history",
  userRow: "user-row",
  addUser: "add-user",
  auditRow: "audit-row",
  notificationItem: "notification-item",
  markAllRead: "mark-all-read",
  unreadBadge: "unread-badge",
  // B: content
  courseRow: "course-row",
  addCourse: "add-course",
  courseForm: "course-form",
  examRow: "exam-row",
  examSettings: "exam-settings",
  noQuestions: "no-questions-badge",
  questionRow: "question-row",
  addQuestion: "add-question",
  questionForm: "question-form",
  csvImport: "csv-import",
  csvPreview: "csv-preview",
  csvErrors: "csv-errors",
  csvCommit: "csv-commit",
  csvTemplate: "csv-template",
  csvExport: "csv-export",
  jansevaRow: "janseva-row",
  stampTypeRow: "stamp-type-row",
  galleryItem: "gallery-item",
  galleryUpload: "gallery-upload",
  bankForm: "bank-form",
  contactForm: "contact-form",
} as const;

/** Every admin page with the test id that proves it rendered its data (null: only a heading). */
export const PAGE_READY: { path: string; ready: string | null; adminOnly: boolean }[] = [
  { path: "/admin", ready: TID.stats, adminOnly: false },
  { path: "/admin/students", ready: TID.studentRow, adminOnly: false },
  { path: studentPath(MOCK_STUDENT_ID), ready: TID.unlock, adminOnly: false },
  { path: "/admin/results", ready: TID.resultRow, adminOnly: false },
  { path: "/admin/certificates", ready: TID.certificateRow, adminOnly: false },
  { path: "/admin/enquiries", ready: TID.enquiryRow, adminOnly: false },
  { path: "/admin/stamp-orders", ready: TID.stampOrderRow, adminOnly: false },
  { path: "/admin/notifications", ready: TID.notificationForm, adminOnly: false },
  { path: "/admin/account", ready: null, adminOnly: false },
  { path: "/admin/courses", ready: TID.courseRow, adminOnly: true },
  { path: "/admin/exams", ready: TID.examRow, adminOnly: true },
  { path: questionsPath(MOCK_EXAM_ID), ready: TID.questionRow, adminOnly: true },
  { path: "/admin/janseva-services", ready: TID.jansevaRow, adminOnly: true },
  { path: "/admin/stamp-types", ready: TID.stampTypeRow, adminOnly: true },
  { path: "/admin/gallery", ready: TID.galleryItem, adminOnly: true },
  { path: "/admin/settings", ready: TID.bankForm, adminOnly: true },
  { path: "/admin/users", ready: TID.userRow, adminOnly: true },
  { path: "/admin/audit-log", ready: TID.auditRow, adminOnly: true },
];

export const byTid = (scope: Page | Locator, id: string): Locator => scope.getByTestId(id);
export const rows = (p: Page, tid: string): Locator => main(p).getByTestId(tid);
export const rowWith = (p: Page, tid: string, text: string | RegExp): Locator => main(p).getByTestId(tid).filter({ hasText: text }).first();
export const adminMenu = (p: Page): Locator => p.getByRole("navigation", { name: /admin menu/i }).first();
export const menuLink = (p: Page, href: string): Locator => adminMenu(p).locator(`a[href="${href}"], a[href^="${href}?"]`);
export const statCard = (p: Page, key: string): Locator => main(p).locator(`[data-testid="${TID.statCard}"][data-key="${key}"]`);
export const field = (scope: Locator, name: string): Locator => scope.locator(`[name="${name}"]`).first();
export const optionInputs = (form: Locator): Locator => form.locator('input[name^="option"], textarea[name^="option"]');
export const searchInput = (p: Page): Locator => main(p).locator(`input[data-testid="${TID.search}"], [data-testid="${TID.search}"] input`).first();
export const paginationControl = (p: Page, name: RegExp): Locator =>
  main(p).getByTestId(TID.pagination).getByRole("link", { name }).or(main(p).getByTestId(TID.pagination).getByRole("button", { name })).first();
export const dialogBox = (p: Page): Locator => p.getByRole("dialog").or(p.getByRole("alertdialog")).filter({ visible: true }).first();
export const cancelIn = (scope: Locator): Locator => scope.getByRole("button", { name: /^(cancel|no|close|go back|keep)/i }).first();
export const confirmIn = (scope: Locator): Locator =>
  scope.getByRole("button", { name: /^(confirm|yes|send|delete|remove|ok|continue|save|create|add|reset|update|unlock|import|change)/i }).last();
/** The form's real submit button first (a form may also hold e.g. "Add syllabus item"), else a button by name. */
export const submitIn = (scope: Locator): Locator =>
  scope
    .locator('button[type="submit"]')
    .or(scope.getByRole("button", { name: /^(save|create|send|submit|update|import|upload|confirm|reset)/i }))
    .first();
export const rowButton = (row: Locator, name: RegExp): Locator => row.getByRole("button", { name }).or(row.getByRole("link", { name })).first();
export const orderActions = (row: Locator): Locator => row.locator(`[data-testid="${TID.orderAction}"]`);
export const notificationItems = (p: Page, read?: boolean): Locator =>
  read === undefined ? main(p).getByTestId(TID.notificationItem) : main(p).locator(`[data-testid="${TID.notificationItem}"][data-read="${read}"]`);

/** Choose a status in status-filter: a <select> (or one inside it), else a button/tab/link named by the status. */
export async function chooseStatus(p: Page, value: string): Promise<void> {
  const box = main(p).getByTestId(TID.statusFilter).first();
  const sel = main(p).locator(`select[data-testid="${TID.statusFilter}"], [data-testid="${TID.statusFilter}"] select`).first();
  if (await sel.count()) {
    await sel.selectOption(value);
    return;
  }
  const name = new RegExp(`^${value}$|^${value.charAt(0)}${value.slice(1).toLowerCase()}$`, "i");
  await box.getByRole("button", { name }).or(box.getByRole("tab", { name })).or(box.getByRole("link", { name })).or(box.getByRole("radio", { name })).first().click();
}

/** Set a control by name: select / radio group / text. */
export async function setField(scope: Locator, name: string, value: string): Promise<void> {
  const ctl = scope.locator(`[name="${name}"]`);
  const first = ctl.first();
  const type = await first.getAttribute("type");
  if (type === "radio") {
    await scope.locator(`[name="${name}"][value="${value}"]`).check({ force: true });
    return;
  }
  const tag = await first.evaluate((el) => el.tagName.toLowerCase());
  if (tag === "select") {
    const match = await first
      .locator("option")
      .evaluateAll(
        (os, v) => (os as HTMLOptionElement[]).find((o) => o.value === v || (o.textContent ?? "").trim().toLowerCase() === v.toLowerCase())?.value,
        value,
      );
    await first.selectOption(match ?? value);
  } else if (type === "checkbox") {
    if (value === "true") await first.check();
    else await first.uncheck();
  } else {
    await first.fill(value);
  }
}

/** Is a form control locked (disabled, readonly or aria-readonly)? */
export const isLocked = (ctl: Locator): Promise<boolean> =>
  ctl.evaluate((el) => {
    const i = el as HTMLInputElement;
    return i.disabled || i.readOnly || el.getAttribute("aria-readonly") === "true" || el.getAttribute("aria-disabled") === "true";
  });

/* ---------------------------------------------------------------- messages (regexes) */

export const ADMIN_ONLY_TEXT = /only (for )?(an )?admin|administrators? only|admin(istrator)? access|ask an admin|not available for staff|need(s)? (an )?admin/i;
export const SENT_TEXT = /sent|delivered|notification (was )?sent/i;
export const ALL_CONFIRM_TEXT = /all|every (verified )?student|\d+ students?/i;
export const SAVED_TEXT = /saved|updated|created|added/i;
export const DELETED_TEXT = /deleted|removed/i;
export const IMPORTED_TEXT = /imported|added|saved/i;
export const CONFLICT_TEXT = /cannot|can't|not allowed|already|conflict/i;
export const ROW_ERROR_TEXT = /row \d+/i;
export const FORM_TEXT = {
  questionRequired: /question (is required|must be at least)/i,
  optionsDifferent: /options must be different/i,
  optionRequired: /option is required|exactly 4 options/i,
  slugFormat: /lower-case letters, numbers and hyphens|slug/i,
  nameRequired: /name (is required|must be at least)/i,
  passwordShort: /at least 12 characters/i,
  email: /valid email/i,
  ifsc: /valid IFSC/i,
  accountNo: /6 to 18 digits/i,
  mobile: /valid (10-digit )?mobile|10-digit|phone/i,
  regNo: /registration no/i,
  title: /title (is required|must be at least)/i,
} as const;
