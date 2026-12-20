/**
 * Phase 3 (admissions) helpers: an admission API client on top of the Phase 2 AuthClient (CSRF on every write),
 * the `admin` / `adminPage` / `apiStudent` fixtures, a mocked logged-in portal for read-only UI tests, and UI
 * helpers for the admission form, the print page and the admin list.
 *
 * Contract: packages/shared/src/api.ts (block "Phase 3: admissions"), schemas/portal.ts (admissionSchema,
 * reviewAdmissionSchema, rejectAdmissionSchema, adminAdmissionsQuerySchema), enums.ts (ADMISSION_STATUSES).
 *
 * Every helper that POSTs must only run with ALLOW_WRITES=1. Admin helpers additionally need QA_ADMIN_EMAIL /
 * QA_ADMIN_PASSWORD (an ADMIN seeded into the LOCAL test DB only, TEST_PLAN §14). Admin password is never sent
 * wrong, so these tests can never lock the QA admin out.
 *
 * UI ASSUMPTIONS (the PM must align these with apps/web; all are tolerant on purpose):
 *  - Routes: /dashboard/admission (My Admission list), /dashboard/admission/new[?course=<slug>] (form),
 *    /dashboard/admission/<id>/print (A4 form), /admin/admissions (admin list; optional /admin/admissions/<id>).
 *  - Form controls by `name`: courseSlug (a <select>, or radios), qualification (textarea/input), signature
 *    (input[type=file]); the declaration is a checkbox named "declaration" OR a checkbox whose accessible name
 *    matches DECLARATION_NAME. Submit button name matches ADMISSION_BUTTON.submit.
 *  - The portal fetches data client-side through the same-origin /api/v1 proxy (so page.route() can mock it).
 *  - Status is shown as the enum word (PENDING / APPROVED / REJECTED), any case.
 *  - Admin list: rows are <tr>/[role=row]/<li>/<article> containing the Admission No, each with Approve/Reject
 *    buttons, OR a link (named by the Admission No) to a detail page that has them. Reject opens a
 *    dialog (role dialog/alertdialog) with a remarks control named "remarks"; approve may open one too.
 *    The search box is [name="q"] or input[type=search].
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
  ADMISSION_SIGNATURE_FIELD,
  COURSES,
  SESSION_COOKIE,
  type AdminAdmissionRowDto,
  type AdmissionDetailDto,
  type AdmissionDto,
  type AdmissionStatus,
  type ApiError,
  type BankDetailsDto,
  type DashboardDto,
  type MeDto,
  type Paginated,
  type ProfileDto,
  type Role,
} from "@vc/shared";
import { ADMIN_SKIP_REASON, API_PREFIX, API_URL, HAS_ADMIN, QA_ADMIN_EMAIL, QA_ADMIN_PASSWORD, WEB_URL } from "./env";
import { QA_TAG, TINY_PNG } from "./phase1";
import { AuthClient, createStudent, main, newStudentSeed, test as phase2Test, type Student, type UploadFile } from "./phase2";

type Playwright = PlaywrightWorkerArgs["playwright"];

/* ---------------------------------------------------------------- contract facts */

/** VCS/ADM/<year>/NNNN (IdGeneratorService; at least 4 digits). */
export const ADMISSION_NO_RE = /^VCS\/ADM\/(\d{4})\/(\d{4,})$/;
export const ADMISSION_NO_IN_TEXT = /VCS\/ADM\/\d{4}\/\d{4,}/;

/** Year of an ISO timestamp in the institute's time zone (the Admission No year). */
export const kolkataYear = (iso: string | Date = new Date()): number =>
  Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", year: "numeric" }).format(new Date(iso)));

export const COURSE_SLUGS: string[] = COURSES.map((c) => c.slug);
export const courseBySlug = (slug: string) => {
  const c = COURSES.find((x) => x.slug === slug);
  if (!c) throw new Error(`Unknown course slug in shared COURSES: ${slug}`);
  return c;
};
/** A random course (seeded by `npm run db:seed`, all active). Distinct courses: pass `exclude`. */
export function pickCourse(exclude: string[] = []): string {
  const pool = COURSE_SLUGS.filter((s) => !exclude.includes(s));
  return pool[Math.floor(Math.random() * pool.length)];
}
/** A slug with the right shape that no course will ever have. */
export const UNKNOWN_COURSE = "qa-no-such-course-zz";

export const qualificationText = (tag = "t"): string => `${QA_TAG} Intermediate (12th), UP Board, 2022 (${tag})`;
export const PNG_SIGNATURE: UploadFile = { name: "signature.png", mimeType: "image/png", buffer: TINY_PNG };

export const printPath = (id: string): string => `/dashboard/admission/${encodeURIComponent(id)}/print`;
export const statusRe = (s: AdmissionStatus): RegExp => new RegExp(`\\b${s}\\b`, "i");

/* ---------------------------------------------------------------- assertions shared by the specs */

export async function expectError(res: APIResponse, status: number, code?: string): Promise<ApiError> {
  const text = await res.text();
  expect(res.status(), text).toBe(status);
  const body = JSON.parse(text) as ApiError;
  if (code) expect(body.error.code, text).toBe(code);
  expect(typeof body.error.message).toBe("string");
  expect(text).not.toMatch(/at \w+ \(|node_modules|\.ts:\d+/); // no stack traces
  return body;
}

/** The 12 Aadhaar digits never appear in a body (also with spaces/dashes stripped). */
export function expectNoFullAadhaar(body: string, aadhaar: string, where: string): void {
  expect(body.includes(aadhaar), `${where}: full Aadhaar in response`).toBe(false);
  expect(body.replace(/[\s-]/g, "").includes(aadhaar), `${where}: full Aadhaar (spaced) in response`).toBe(false);
}

/** Admission DTO shape (AdmissionDto). */
export function expectAdmissionDto(a: AdmissionDto): void {
  expect(typeof a.id).toBe("string");
  expect(a.id.length).toBeGreaterThan(0);
  expect(a.admissionNo).toMatch(ADMISSION_NO_RE);
  expect(typeof a.courseSlug).toBe("string");
  expect(typeof a.courseName).toBe("string");
  expect(["PENDING", "APPROVED", "REJECTED", "COMPLETED"]).toContain(a.status);
  expect(Number.isNaN(Date.parse(a.createdAt)), `createdAt ${a.createdAt}`).toBe(false);
}

/* ---------------------------------------------------------------- admission API client */

export interface ApplyInput {
  courseSlug?: string;
  qualification?: string;
  /** undefined/null = no signature file. */
  signature?: UploadFile | null;
  /** Extra multipart fields (e.g. a smuggled `status`). */
  extra?: Record<string, string>;
  /** Drop these fields from the body. */
  omit?: ("courseSlug" | "qualification")[];
}

export function admissionMultipart(input: ApplyInput): Record<string, string | UploadFile> {
  const body: Record<string, string | UploadFile> = {
    courseSlug: input.courseSlug ?? pickCourse(),
    qualification: input.qualification ?? qualificationText(),
    ...input.extra,
  };
  for (const k of input.omit ?? []) delete body[k];
  if (input.signature) body[ADMISSION_SIGNATURE_FIELD] = input.signature;
  return body;
}

/** POST /me/admissions (multipart, CSRF unless csrf: false). */
export function applyViaApi(client: AuthClient, input: ApplyInput = {}, opts: { csrf?: boolean } = {}): Promise<APIResponse> {
  return client.write("POST", "/me/admissions", { multipart: admissionMultipart(input), csrf: opts.csrf });
}

/** applyViaApi + expect 201, returns the AdmissionDto. */
export async function applyOk(client: AuthClient, input: ApplyInput = {}): Promise<AdmissionDto> {
  const res = await applyViaApi(client, input);
  const text = await res.text();
  expect(res.status(), `POST /me/admissions: ${text}`).toBe(201);
  return JSON.parse(text) as AdmissionDto;
}

export const myAdmissions = (client: AuthClient): Promise<APIResponse> => client.request.get(client.url("/me/admissions"));
export const myAdmission = (client: AuthClient, id: string): Promise<APIResponse> =>
  client.request.get(client.url(`/me/admissions/${encodeURIComponent(id)}`));
export async function myAdmissionList(client: AuthClient): Promise<AdmissionDto[]> {
  const res = await myAdmissions(client);
  expect(res.status(), await res.text()).toBe(200);
  return (await res.json()) as AdmissionDto[];
}

/** POST /admin/admissions/:id/approve. remarks undefined → `{}`. */
export function approve(admin: AuthClient, id: string, remarks?: string, opts: { csrf?: boolean } = {}): Promise<APIResponse> {
  return admin.write("POST", `/admin/admissions/${encodeURIComponent(id)}/approve`, {
    data: remarks === undefined ? {} : { remarks },
    csrf: opts.csrf,
  });
}
/** POST /admin/admissions/:id/reject. remarks undefined → `{}` (expected 422). */
export function reject(admin: AuthClient, id: string, remarks?: string, opts: { csrf?: boolean } = {}): Promise<APIResponse> {
  return admin.write("POST", `/admin/admissions/${encodeURIComponent(id)}/reject`, {
    data: remarks === undefined ? {} : { remarks },
    csrf: opts.csrf,
  });
}
export async function approveOk(admin: AuthClient, id: string, remarks?: string): Promise<AdmissionDto> {
  const res = await approve(admin, id, remarks);
  const text = await res.text();
  expect(res.status(), `approve: ${text}`).toBe(200);
  return JSON.parse(text) as AdmissionDto;
}
export async function rejectOk(admin: AuthClient, id: string, remarks = `${QA_TAG} rejected by QA`): Promise<AdmissionDto> {
  const res = await reject(admin, id, remarks);
  const text = await res.text();
  expect(res.status(), `reject: ${text}`).toBe(200);
  return JSON.parse(text) as AdmissionDto;
}

/** GET /admin/admissions?status=&q=&page=&limit= */
export function adminList(admin: AuthClient, query: Record<string, string | number | undefined> = {}): Promise<APIResponse> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined) qs.set(k, String(v));
  const s = qs.toString();
  return admin.request.get(admin.url(`/admin/admissions${s ? `?${s}` : ""}`));
}
export async function adminRows(admin: AuthClient, query: Record<string, string | number | undefined> = {}): Promise<Paginated<AdminAdmissionRowDto>> {
  const res = await adminList(admin, query);
  expect(res.status(), await res.text()).toBe(200);
  return (await res.json()) as Paginated<AdminAdmissionRowDto>;
}
export const adminDetail = (admin: AuthClient, id: string): Promise<APIResponse> =>
  admin.request.get(admin.url(`/admin/admissions/${encodeURIComponent(id)}`));

/** Log the QA admin in on `client` (never with a wrong password). Throws unless the account is ADMIN/STAFF. */
export async function loginAdmin(client: AuthClient): Promise<MeDto> {
  if (!HAS_ADMIN) throw new Error(ADMIN_SKIP_REASON);
  const res = await client.login(QA_ADMIN_EMAIL, QA_ADMIN_PASSWORD);
  const text = await res.text();
  if (res.status() !== 200) throw new Error(`QA admin login → ${res.status()} ${text} (is the admin seeded into this LOCAL DB?)`);
  const me = JSON.parse(text) as MeDto;
  if (me.role !== "ADMIN" && me.role !== "STAFF") throw new Error(`QA_ADMIN_EMAIL logs in as ${me.role}, expected ADMIN`);
  return me;
}

/* ---------------------------------------------------------------- students on fresh API contexts */

export interface ApiStudent {
  client: AuthClient;
  student: Student;
  ctx: APIRequestContext;
}

/** A verified student on its own cookie jar at API_URL (register + outbox code + verify). Dispose `ctx` after. */
export async function newApiStudent(playwright: Playwright, mailRequest: APIRequestContext, tag = "adm"): Promise<ApiStudent> {
  const ctx = await playwright.request.newContext();
  const client = new AuthClient(ctx, API_URL);
  const student = await createStudent(client, mailRequest, newStudentSeed(tag));
  return { client, student, ctx };
}

/* ---------------------------------------------------------------- fixtures */

/**
 * Extends the Phase 2 fixtures (`student`, `studentClient`) with:
 *  - `admin` (worker scope): AuthClient logged in as the QA admin on its own API_URL context (CSRF on writes).
 *  - `adminPage`: a second browser page (same device emulation as the project) logged in as the QA admin
 *    through WEB_URL's /api proxy, for admin UI steps next to a student `page`.
 *  - `apiStudent`: a verified student on its own API_URL context (API specs).
 * Gate admin tests with `test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON)` and every writer with ALLOW_WRITES.
 */
export const test = phase2Test.extend<{ adminPage: Page; apiStudent: ApiStudent }, { admin: AuthClient }>({
  admin: [
    async ({ playwright }, use) => {
      const ctx = await playwright.request.newContext();
      const client = new AuthClient(ctx, API_URL);
      await loginAdmin(client);
      await use(client);
      await ctx.dispose();
    },
    { scope: "worker" },
  ],
  adminPage: async (
    { browser, contextOptions, viewport, isMobile, hasTouch, userAgent, deviceScaleFactor, locale, timezoneId, baseURL },
    use,
  ) => {
    const ctx = await browser.newContext({
      ...contextOptions,
      viewport,
      isMobile,
      hasTouch,
      userAgent,
      deviceScaleFactor,
      locale,
      timezoneId,
      baseURL,
      reducedMotion: "reduce",
    });
    await loginAdmin(new AuthClient(ctx.request, WEB_URL));
    const page = await ctx.newPage();
    await use(page);
    await ctx.close();
  },
  apiStudent: async ({ playwright, request }, use) => {
    const s = await newApiStudent(playwright, request, "adm");
    await use(s);
    await s.ctx.dispose();
  },
});
export { expect };

/* ---------------------------------------------------------------- mocked portal (read-only UI tests) */

export const MOCK_ADMISSION_ID = "qa-mock-admission-0001";
export const MOCK_REG_NO = "VCS26-000999";
export const MOCK_ADMISSION_NO = `VCS/ADM/${kolkataYear()}/9999`;
export const MOCK_AADHAAR_LAST4 = "4321";

export const fakeMe = (role: Role = "STUDENT"): MeDto => ({
  id: `qa-mock-${role.toLowerCase()}`,
  email: `qa+mock-${role.toLowerCase()}@example.test`,
  role,
  ...(role === "STUDENT" ? { regNo: MOCK_REG_NO, fullName: "Qamock Student" } : { fullName: "Qamock Admin" }),
});

export const fakeProfile = (): ProfileDto => ({
  regNo: MOCK_REG_NO,
  email: "qa+mock-student@example.test",
  fullName: "Qamock Student",
  fatherName: "Qa Father",
  motherName: "Qa Mother",
  dob: "2004-05-17",
  gender: "MALE",
  mobile: "9876543210",
  address: `${QA_TAG} Main Road, Seohara`,
  district: "Bijnor",
  state: "Uttar Pradesh",
  pincode: "246746",
  aadhaarMasked: `XXXX XXXX ${MOCK_AADHAAR_LAST4}`,
  createdAt: "2026-12-01T10:00:00.000Z",
});

export const SAMPLE_BANK: BankDetailsDto = {
  accountName: "Vishal Computers QA",
  bankName: "QA Test Bank",
  accountNo: "000111222333",
  ifsc: "QATB0000123",
  branch: "Seohara",
  upiId: "qa@upi",
};

export function fakeDetail(
  over: Partial<AdmissionDetailDto> = {},
  opts: { bank?: BankDetailsDto | null; courseSlug?: string } = {},
): AdmissionDetailDto {
  const c = courseBySlug(opts.courseSlug ?? over.courseSlug ?? COURSE_SLUGS[0]);
  const p = fakeProfile();
  const d: AdmissionDetailDto = {
    id: MOCK_ADMISSION_ID,
    admissionNo: MOCK_ADMISSION_NO,
    courseSlug: c.slug,
    courseName: c.name,
    status: "PENDING",
    createdAt: new Date().toISOString(),
    qualification: qualificationText("mock"),
    student: {
      regNo: p.regNo,
      fullName: p.fullName,
      fatherName: p.fatherName,
      motherName: p.motherName,
      dob: p.dob,
      gender: p.gender,
      mobile: p.mobile,
      email: p.email,
      address: p.address,
      district: p.district,
      state: p.state,
      pincode: p.pincode,
      aadhaarMasked: p.aadhaarMasked,
    },
    course: { slug: c.slug, name: c.name, nameHi: c.nameHi, durationMonths: c.durationMonths, fee: c.fee },
    ...over,
  };
  if (opts.bank) d.bank = opts.bank;
  else delete d.bank;
  return d;
}

/** AdmissionDto part of a detail (what lists return). */
export const toDto = (d: AdmissionDetailDto): AdmissionDto => ({
  id: d.id,
  admissionNo: d.admissionNo,
  courseSlug: d.courseSlug,
  courseName: d.courseName,
  status: d.status,
  createdAt: d.createdAt,
  ...(d.remarks ? { remarks: d.remarks } : {}),
  ...(d.reviewedAt ? { reviewedAt: d.reviewedAt } : {}),
});

export const toAdminRow = (d: AdmissionDetailDto): AdminAdmissionRowDto => ({
  ...toDto(d),
  regNo: d.student.regNo,
  studentName: d.student.fullName,
  email: d.student.email,
  mobile: d.student.mobile,
});

export const fakeDashboard = (latest?: AdmissionDto): DashboardDto => {
  const p = fakeProfile();
  return {
    counts: {
      totalCourses: latest && latest.status !== "REJECTED" ? 1 : 0,
      activeCourses: latest?.status === "APPROVED" ? 1 : 0,
      completedCourses: 0,
      certificates: 0,
    },
    profile: { regNo: p.regNo, fullName: p.fullName, email: p.email, mobile: p.mobile, aadhaarMasked: p.aadhaarMasked },
    ...(latest ? { latestAdmission: latest } : {}),
    // Phase 6: required field (DashboardDto.unreadNotifications).
    unreadNotifications: 0,
  };
};

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

export interface MockPortalOptions {
  role?: Role;
  /** Admissions of the mocked student (newest first). Default: none. The array is read on every request (mutable). */
  admissions?: AdmissionDetailDto[];
  /** Rows for GET /admin/admissions (ADMIN/STAFF only; a STUDENT gets 403). Default: built from `admissions`. */
  adminRows?: AdminAdmissionRowDto[];
}

/**
 * Pretend a user is logged in WITHOUT touching the API: a forged vc_session cookie (the web proxy only checks
 * that it exists) + GET mocks for /auth/me, /me/profile, /me/dashboard, /me/admissions[/:id], /admin/admissions[/:id].
 * Other GET /me/* answer `[]` (empty lists, so a 401 from the real API cannot bounce the page to /login).
 * Non-GET requests fall through to earlier routes: call blockApiWrites(page) FIRST, then this, then any write mocks.
 */
export async function mockPortal(page: Page, opts: MockPortalOptions = {}): Promise<void> {
  const role = opts.role ?? "STUDENT";
  const admissions = opts.admissions ?? [];
  // Read lazily, so a test can push/replace items in `admissions` (e.g. after a mocked POST) and the next GET sees it.
  const rows = () => opts.adminRows ?? admissions.map(toAdminRow);
  const isStaff = role === "ADMIN" || role === "STAFF";
  await page.context().addCookies([{ name: SESSION_COOKIE, value: "qa-mock-" + "c".repeat(40), url: WEB_URL }]);
  await page.route("**/api/v1/**", async (route) => {
    const req = route.request();
    if (req.method() !== "GET") return route.fallback();
    const url = new URL(req.url());
    const path = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) : url.pathname;
    const forbidden = { error: { code: "FORBIDDEN", message: "You do not have access to this page." } };
    const notFound = { error: { code: "NOT_FOUND", message: "Admission not found" } };
    if (path === "/auth/me") return json(route, 200, fakeMe(role));
    if (path === "/me/profile") return isStaff ? json(route, 403, forbidden) : json(route, 200, fakeProfile());
    if (path === "/me/dashboard") return json(route, 200, fakeDashboard(admissions[0] ? toDto(admissions[0]) : undefined));
    if (path === "/me/admissions") return json(route, 200, admissions.map(toDto));
    let m = path.match(/^\/me\/admissions\/([^/]+)$/);
    if (m) {
      const d = admissions.find((a) => a.id === decodeURIComponent(m![1]));
      return d ? json(route, 200, d) : json(route, 404, notFound);
    }
    if (path === "/admin/admissions") {
      if (!isStaff) return json(route, 403, forbidden);
      const items = rows();
      const body: Paginated<AdminAdmissionRowDto> = { items, page: 1, limit: 20, total: items.length };
      return json(route, 200, body);
    }
    m = path.match(/^\/admin\/admissions\/([^/]+)$/);
    if (m) {
      if (!isStaff) return json(route, 403, forbidden);
      const d = admissions.find((a) => a.id === decodeURIComponent(m![1]));
      return d ? json(route, 200, d) : json(route, 404, notFound);
    }
    if (path.startsWith("/admin/")) return isStaff ? json(route, 200, { items: [], page: 1, limit: 20, total: 0 }) : json(route, 403, forbidden);
    if (path.startsWith("/me/")) return json(route, 200, []);
    return route.fallback();
  });
}

/* ---------------------------------------------------------------- UI helpers */

/** Wait until the portal finished loading: page load + no aria-busy region in main. Never "networkidle". */
export async function waitForPortal(page: Page): Promise<void> {
  await page.waitForLoadState("load");
  await expect(page.locator('main [aria-busy="true"]').filter({ visible: true })).toHaveCount(0, { timeout: 15_000 });
}

/** React attaches __reactProps$/__reactFiber$ keys to DOM nodes on hydration; wait for them before filling. */
export async function waitHydrated(control: Locator, timeout = 15_000): Promise<void> {
  await expect(control).toBeAttached({ timeout });
  await expect
    .poll(() => control.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps$") || k.startsWith("__reactFiber$"))), {
      timeout,
      message: "form control never hydrated",
    })
    .toBe(true);
}

export const admissionField = (page: Page, name: "courseSlug" | "qualification" | "declaration" | "remarks" | "q"): Locator =>
  main(page).locator(`[name="${name}"]`).first();
export const signatureInput = (page: Page): Locator =>
  main(page).locator(`input[type="file"][name="${ADMISSION_SIGNATURE_FIELD}"]`).or(main(page).locator('input[type="file"]')).first();

export const DECLARATION_NAME = /declar|i confirm|i agree|i hereby|true and correct|correct to the best/i;
export const declarationBox = (page: Page): Locator =>
  main(page).locator('input[type="checkbox"][name="declaration"]').or(main(page).getByRole("checkbox", { name: DECLARATION_NAME })).first();

export const DECLARATION_ERROR =
  /(declar|confirm|agree|accept|tick|check).{0,60}(required|must|please)|(required|must|please).{0,60}(declar|confirm|agree|accept|tick|check)/i;
/** Print page / detail for an id the student does not own or that does not exist. */
export const NOT_FOUND_TEXT = /not found|does ?n[o']t exist|no (such )?admission|could not find|couldn't find/i;
/** /admin/* opened by a student. */
export const NO_ACCESS_TEXT =
  /not authori[sz]ed|no access|access denied|(don'?t|do not) have (access|permission)|forbidden|admins? only|staff only|only (for )?(admin|staff)|permission/i;

export const ADMISSION_BUTTON = {
  submit: /^(submit|apply|send|confirm)/i,
  approve: /^approve/i,
  reject: /^reject/i,
  print: /print|save as pdf/i,
  apply: /apply/i,
} as const;

/** Selected course: the <select> value, or the checked radio's value ("" if none). */
export async function selectedCourse(page: Page): Promise<string> {
  const ctl = main(page).locator('[name="courseSlug"]');
  const first = ctl.first();
  const tag = await first.evaluate((el) => el.tagName.toLowerCase());
  if (tag === "select" || (await first.getAttribute("type")) !== "radio") return first.inputValue();
  const checked = main(page).locator('[name="courseSlug"]:checked');
  return (await checked.count()) ? ((await checked.first().getAttribute("value")) ?? "") : "";
}

export async function chooseCourse(page: Page, slug: string): Promise<void> {
  const ctl = main(page).locator('[name="courseSlug"]');
  const first = ctl.first();
  const tag = await first.evaluate((el) => el.tagName.toLowerCase());
  if (tag === "select") {
    await expect(first.locator(`option[value="${slug}"]`)).toHaveCount(1, { timeout: 15_000 });
    await first.selectOption(slug);
  } else {
    await main(page).locator(`[name="courseSlug"][value="${slug}"]`).check({ force: true });
  }
}

/** Fill /dashboard/admission/new. Waits for hydration first. */
export async function fillAdmissionForm(
  page: Page,
  input: { courseSlug?: string; qualification?: string; signature?: UploadFile | null; declaration?: boolean },
): Promise<void> {
  await waitHydrated(admissionField(page, "qualification"));
  await waitForPortal(page);
  if (input.courseSlug) await chooseCourse(page, input.courseSlug);
  if (input.qualification !== undefined) await admissionField(page, "qualification").fill(input.qualification);
  if (input.signature) await signatureInput(page).setInputFiles(input.signature);
  if (input.declaration !== false) await declarationBox(page).check();
}

export const submitButton = (page: Page): Locator => main(page).getByRole("button", { name: ADMISSION_BUTTON.submit }).first();

/** True if the stylesheet set contains `@page { size: A4 ... }` (also inside @media print). */
export async function hasA4PageRule(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const walk = (rules: CSSRuleList): boolean => {
      for (const r of Array.from(rules)) {
        if (r.constructor.name === "CSSPageRule" || r.type === 6) {
          if (/size\s*:\s*[^;]*\bA4\b/i.test(r.cssText)) return true;
        }
        const nested = (r as CSSGroupingRule).cssRules;
        if (nested && walk(nested)) return true;
      }
      return false;
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        if (walk(sheet.cssRules)) return true;
      } catch {
        /* cross-origin sheet: skip */
      }
    }
    return Array.from(document.querySelectorAll("style")).some((s) => /@page[^{]*\{[^}]*size\s*:\s*[^;}]*\bA4\b/i.test(s.textContent ?? ""));
  });
}

/** Site chrome outside <main>: header/banner and footer/contentinfo. */
export const siteChrome = (page: Page): Locator =>
  page.locator(":is(header, footer, [role='banner'], [role='contentinfo']):not(main *)");
/** WhatsApp links/buttons (wa.me or *.whatsapp.com), matched by href prefix (host), not by substring. */
export const whatsappLinks = (page: Page): Locator =>
  page.locator("a[href^='https://wa.me/'], a[href^='https://api.whatsapp.com/'], a[href^='https://web.whatsapp.com/']");
export const printButton = (page: Page): Locator =>
  // Buttons only: the portal sidebar link "My Admission – Apply and print your form" also mentions printing.
  page.getByRole("button", { name: ADMISSION_BUTTON.print });

/** A4 portrait width at 96 dpi: 210 mm = 793.7 px. */
export const A4_WIDTH_PX = 794;

/* ---------------------------------------------------------------- admin UI helpers */

/** The innermost row/card in the admin list that shows this Admission No. */
export const adminRow = (page: Page, admissionNo: string): Locator =>
  main(page).locator("tr, [role='row'], li, article").filter({ hasText: admissionNo }).last();

/** Type into the admin search box (if there is one) and wait for the filtered list request. */
export async function adminSearch(page: Page, q: string): Promise<void> {
  const box = main(page).locator('[name="q"], input[type="search"]').first();
  if (!(await box.count())) return;
  await waitHydrated(box);
  const listed = page.waitForResponse(
    (r) => r.request().method() === "GET" && new URL(r.url()).pathname.endsWith("/admin/admissions") && new URL(r.url()).searchParams.get("q") === q,
    { timeout: 10_000 },
  );
  await box.fill(q);
  await box.press("Enter").catch(() => undefined);
  await listed.catch(() => undefined); // a client-side filter sends nothing; the row check below still applies
}

/** Click Approve/Reject for this admission: in its row, else on its detail page (link named by the Admission No). */
export async function clickDecision(page: Page, admissionNo: string, action: "approve" | "reject"): Promise<void> {
  const name = ADMISSION_BUTTON[action];
  const row = adminRow(page, admissionNo);
  await expect(row).toBeVisible({ timeout: 15_000 });
  const inRow = row.getByRole("button", { name });
  if (await inRow.count()) {
    await inRow.first().click();
    return;
  }
  await row.getByRole("link").first().click();
  await page.waitForURL((u) => /^\/admin\/admissions\/[^/]+$/.test(u.pathname));
  await waitForPortal(page);
  await main(page).getByRole("button", { name }).first().click();
}

export const dialog = (page: Page): Locator => page.getByRole("dialog").or(page.getByRole("alertdialog")).first();
