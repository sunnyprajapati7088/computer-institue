import type { APIRequestContext } from "@playwright/test";
import {
  ENQUIRY_SUBJECTS,
  LOGIN_RULES,
  QUESTION_CSV_COLUMNS,
  STAMP_TYPES,
  type AdminCourseDto,
  type AdminGalleryImageDto,
  type AdminJansevaServiceDto,
  type AdminNotificationRowDto,
  type AdminQuestionDto,
  type AdminSettingsDto,
  type AdminStampOrderDto,
  type AdminStampTypeDto,
  type AdminUserDto,
  type AdmissionDetailDto,
  type ContactSettingsDto,
  type DashboardDto,
  type Paginated,
  type QuestionImportResultDto,
  type StampOrderStatus,
} from "@vc/shared";
import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, QA_ADMIN_EMAIL, WRITES_SKIP_REASON, api, listItems } from "../support/env";
import { FAKE_EXE, QA_TAG, TINY_PNG, csrfHeaders, oversizePng } from "../support/phase1";
import { AuthClient, maskedAadhaar, rand } from "../support/phase2";
import { applyOk, approveOk, myAdmission, newApiStudent, pickCourse } from "../support/phase3";
import { approvedStudent, nullAnswers, startOk, submit } from "../support/phase4";
import { QA_DB_ENABLED, passedStudent } from "../support/phase5";
import {
  CSV_MAX_ROWS,
  SAMPLE_BANK,
  STAMP_ORDER_FLOW,
  STAMP_STATUSES,
  UTF8_BOM,
  auditOk,
  certificatesOk,
  coursesOk,
  createCourse,
  createJanseva,
  createQuestion,
  createStaffUser,
  createStampType,
  createUser,
  csvFile,
  deleteBank,
  deleteGallery,
  deleteQuestion,
  deleteUser,
  enquiriesOk,
  examsOk,
  expect,
  expectApiError,
  expectAudit,
  expectCsvHeaders,
  expectNoSecrets,
  expectPaginated,
  expectStatsShape,
  exportQuestions,
  filesLocal,
  FILES_LOCAL_SKIP_REASON,
  getSettings,
  getStudent,
  hasBom,
  importQuestions,
  letterIndex,
  listAuditLogs,
  listCertificatesAdmin,
  listEnquiries,
  listGallery,
  listResults,
  listSentNotifications,
  listStudents,
  markRead,
  meOk,
  myNotifications,
  myNotificationsOk,
  newCourse,
  newQuestion,
  okJson,
  parseCsv,
  patchCourse,
  patchEnquiry,
  patchExam,
  patchGallery,
  patchJanseva,
  patchQuestion,
  patchStampOrder,
  patchStampType,
  patchUser,
  putBank,
  putContact,
  qRow,
  qaSlug,
  questionCsv,
  questionsOk,
  removeStaffUser,
  resultsCsv,
  resultsOk,
  sendNotification,
  settingsOk,
  staffEmail,
  staffPassword,
  stampOrdersOk,
  statsOk,
  studentOk,
  studentsCsv,
  studentsOk,
  test,
  unlockStudent,
  uploadGallery,
  usersOk,
} from "../support/phase6";

/**
 * Phase 6 admin API behaviour (contract: packages/shared api.ts "Phase 6: admin panel", schemas/admin.ts).
 * Desktop only (@api). Every test needs ALLOW_WRITES=1 (write guard: local DB, in-memory uploads, outbox mail) and the
 * QA admin (QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD). Results need a course with active questions (Phase 4 precondition,
 * QA_EXAM_COURSE); the certificate-row test needs QA_DB_URL (pass); gallery needs GET /health → filesLocal: true.
 *
 * Side effects and clean-up (other suites rely on these, restored in finally / afterAll):
 *  - courses / Janseva services / stamp types created here are switched off (isActive=false) as soon as the test is
 *    done: smoke/phase1 compare the public lists to the seed (13 courses, 10 stamp types, seeded Janseva slugs).
 *    Run Phase 6 writes in their own run (--grep @phase6), not in parallel with @smoke / @phase1.
 *  - contact settings and the bank setting are snapshotted and restored.
 *  - staff users are deleted; a notification to ALL adds one unread row for every verified student in the test DB.
 *
 * Assumptions to confirm with Backend (contract is silent):
 *  - audit action names: "<entity>.<verb>" with entity in camelCase: student.unlock, enquiry.update,
 *    stampOrder.update, notification.send, course.create/update, exam.update, question.create/update/delete/import,
 *    jansevaService.*, stampType.*, gallery(Image).*, settings.*, user.create/update/delete (matched loosely by regex).
 *  - POST /admin/notifications with an unknown Reg No → 404 (422 accepted).
 *  - CSV "row N" counts the header as row 1 (data rows 2, 3, …); row-of-data numbering is accepted too.
 *  - CSV export escapes cells starting with = + - @ by prefixing an apostrophe (any prefix accepted).
 *  - PATCH /admin/courses/:slug with a `slug` in the body: ignored (200, slug unchanged) or 422.
 *  - GET /admin/students/export.csv takes the same ?q as the list (the test also accepts a full export).
 */

/* ------------------------------------------------------------------ local helpers */

const uniq = () => `${Date.now().toString(36)}${rand()}`;
const cleanupCourses = new Set<string>();
const cleanupJanseva = new Set<string>();
const cleanupStampTypes = new Set<string>();

async function createCourseOk(admin: AuthClient, over: Parameters<typeof newCourse>[0] = {}): Promise<AdminCourseDto> {
  const input = newCourse(over);
  cleanupCourses.add(input.slug);
  return okJson<AdminCourseDto>(await createCourse(admin, input), 201, "POST /admin/courses");
}

/** Public enquiry (no session) with a unique name; returns the admin row. */
async function newEnquiry(request: APIRequestContext, admin: AuthClient, extra: Record<string, string> = {}) {
  const name = `Qa Enquirer ${uniq()}`;
  const res = await request.post(api("/enquiries"), {
    headers: await csrfHeaders(request),
    data: { name, phone: "9876543210", email: "qa@example.test", subject: ENQUIRY_SUBJECTS[3], message: `${QA_TAG} admin suite enquiry`, ...extra },
  });
  expect(res.status(), await res.text()).toBe(201);
  return { name, rows: (await enquiriesOk(admin, { q: name })).items };
}

/** Public stamp order (multipart, no image); returns the admin row. */
async function newStampOrder(request: APIRequestContext, admin: AuthClient): Promise<AdminStampOrderDto> {
  const res = await request.post(api("/stamp-orders"), {
    headers: await csrfHeaders(request),
    multipart: {
      customerName: `Qa Customer ${uniq()}`,
      mobile: "9876543210",
      email: "qa@example.test",
      stampType: STAMP_TYPES[0].name,
      size: STAMP_TYPES[0].size,
      quantity: "1",
      requiredText: `${QA_TAG} VISHAL COMPUTERS`,
      address: `${QA_TAG} Seohara, Bijnor`,
    },
  });
  expect(res.status(), await res.text()).toBe(201);
  const { orderNo } = (await res.json()) as { orderNo: string };
  const rows = (await stampOrdersOk(admin, { q: orderNo })).items;
  expect(rows.map((r) => r.orderNo)).toEqual([orderNo]);
  return rows[0];
}

const regNoOf = async (c: AuthClient): Promise<string> => (await meOk(c)).regNo!;

test.describe("Admin API @phase6 @api", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  test.afterAll(async ({ admin }) => {
    for (const slug of cleanupCourses) await patchCourse(admin, slug, { isActive: false });
    for (const id of cleanupJanseva) await patchJanseva(admin, id, { isActive: false });
    for (const id of cleanupStampTypes) await patchStampType(admin, id, { isActive: false });
  });

  /* ============================================================ stats + students */

  test.describe("stats and students", () => {
    test("GET /admin/stats: every counter is a non-negative integer (ADMIN and STAFF)", async ({ admin, staff }) => {
      const s = await statsOk(admin);
      expectStatsShape(s);
      expect(s.content.activeCourses).toBeGreaterThanOrEqual(1);
      expect(s.stampOrders.open).toBeGreaterThanOrEqual(0);
      expectStatsShape(await statsOk(staff.client));
    });

    test("students: search by Reg No / email / mobile / name finds exactly that student; detail masks Aadhaar only", async ({ admin, apiStudent }) => {
      const st = apiStudent.student;
      for (const q of [st.regNo, st.regNo.toLowerCase(), st.email.toUpperCase(), st.mobile, st.fullName, `  ${st.regNo}  `]) {
        const page = await studentsOk(admin, { q });
        expectPaginated(page);
        expect(page.items.map((r) => r.regNo), `q=${q}`).toContain(st.regNo);
        if (q !== st.fullName) expect(page.items, `q=${q}`).toHaveLength(1);
      }
      const row = (await studentsOk(admin, { q: st.regNo })).items[0];
      expect(row).toMatchObject({ regNo: st.regNo, fullName: st.fullName, email: st.email, mobile: st.mobile, district: st.district, admissions: 0, locked: false });
      expect(row.id).not.toMatch(/^\d+$/);
      const listText = await (await listStudents(admin, { q: st.regNo })).text();
      expectNoSecrets(listText, "GET /admin/students", st.aadhaar);

      const res = await getStudent(admin, row.id);
      const text = await res.text();
      expect(res.status(), text).toBe(200);
      expectNoSecrets(text, "GET /admin/students/:id", st.aadhaar);
      const d = JSON.parse(text) as Awaited<ReturnType<typeof studentOk>>;
      expect(d).toMatchObject({ id: row.id, regNo: st.regNo, fatherName: st.fatherName, dob: st.dob, gender: st.gender, pincode: st.pincode });
      expect(d.aadhaarMasked).toBe(maskedAadhaar(st.aadhaar));
      expect(Array.isArray(d.admissionsList) && Array.isArray(d.results) && Array.isArray(d.certificates)).toBe(true);
      // memory:// is the test API's in-memory file store (filesLocal); real deployments give https URLs.
      if (d.photoUrl) expect(d.photoUrl).toMatch(/^(https?:\/\/|\/|memory:\/\/)/);
    });

    test("students: newest first, paging, and query validation (q > 80, limit 101, page 0 → 422)", async ({ admin }) => {
      const p1 = await studentsOk(admin, { limit: 2 });
      expectPaginated(p1, 2);
      for (let i = 1; i < p1.items.length; i++) expect(Date.parse(p1.items[i - 1].createdAt)).toBeGreaterThanOrEqual(Date.parse(p1.items[i].createdAt));
      const p2 = await studentsOk(admin, { limit: 1, page: 2 });
      expectPaginated(p2, 1, 2);
      for (const bad of [{ q: "x".repeat(81) }, { limit: 101 }, { limit: 0 }, { page: 0 }, { page: "abc" }]) {
        await expectApiError(await listStudents(admin, bad), 422, "VALIDATION_FAILED");
      }
    });

    test("students: a student's admission shows up in the detail (admissionsList, admissions count)", async ({ admin, apiStudent }) => {
      const a = await applyOk(apiStudent.client, { courseSlug: pickCourse() });
      const row = (await studentsOk(admin, { q: apiStudent.student.regNo })).items[0];
      expect(row.admissions).toBe(1);
      const d = await studentOk(admin, row.id);
      expect(d.admissionsList.map((x) => x.id)).toEqual([a.id]);
    });

    test(`unlock: ${LOGIN_RULES.maxFailedLogins} wrong passwords lock the account; POST unlock clears it (audited)`, async ({ admin, apiStudent, playwright }) => {
      const st = apiStudent.student;
      const ctx = await playwright.request.newContext();
      try {
        const c = new AuthClient(ctx);
        for (let i = 0; i < LOGIN_RULES.maxFailedLogins; i++) await c.login(st.email, `${st.password}-wrong`);
        expect((await c.login(st.email, st.password)).status(), "locked").toBe(429);
        const row = (await studentsOk(admin, { q: st.regNo })).items[0];
        expect(row.locked).toBe(true);
        expect(await okJson(await unlockStudent(admin, row.id), 200, "POST unlock")).toEqual({ ok: true });
        expect((await studentsOk(admin, { q: st.regNo })).items[0].locked).toBe(false);
        expect((await c.login(st.email, st.password)).status(), "login after unlock").toBe(200);
        await expectAudit(admin, { action: /^student\.unlock$/i, entityId: row.id, actorEmail: QA_ADMIN_EMAIL });
        await expectApiError(await unlockStudent(admin, row.id, { csrf: false }), 403, "CSRF_FAILED");
      } finally {
        await ctx.dispose();
      }
    });

    test("STAFF can search students and unlock (STAFF + ADMIN in the role matrix); audit names the staff email", async ({ staff, apiStudent, admin }) => {
      const row = (await studentsOk(staff.client, { q: apiStudent.student.regNo })).items[0];
      expect(row.regNo).toBe(apiStudent.student.regNo);
      expect((await unlockStudent(staff.client, row.id)).status()).toBe(200);
      await expectAudit(admin, { action: /^student\.unlock$/i, entityId: row.id, actorEmail: staff.email });
    });

    test("students CSV export: text/csv, attachment, no-store, UTF-8 BOM, the student's row, no Aadhaar", async ({ admin, apiStudent }) => {
      const st = apiStudent.student;
      const res = await studentsCsv(admin, { q: st.regNo });
      expect(res.status(), await res.text()).toBe(200);
      expectCsvHeaders(res);
      const buf = await res.body();
      expect(hasBom(buf), "UTF-8 BOM").toBe(true);
      const text = buf.toString("utf8");
      expectNoSecrets(text, "students.csv", st.aadhaar);
      const rows = parseCsv(text);
      expect(rows.length).toBeGreaterThanOrEqual(2);
      expect(rows[0].join(",")).toMatch(/reg/i);
      expect(text).toContain(st.regNo);
    });
  });

  /* ============================================================ results + certificates */

  test.describe("results and certificates", () => {
    test("results: a failed attempt is listed with filters passed / status / courseSlug / q; CSV export", async ({ admin, playwright, request }) => {
      test.setTimeout(90_000);
      const s = await approvedStudent(playwright, request, admin, { tag: "p6-res" });
      try {
        const a = await startOk(s.client, s.exam.examId);
        expect((await submit(s.client, a.id, { answers: nullAnswers(a) })).status()).toBe(200);
        const regNo = s.student.regNo;
        const mine = await resultsOk(admin, { q: regNo });
        expectPaginated(mine);
        expect(mine.items).toHaveLength(1);
        const r = mine.items[0];
        expect(r).toMatchObject({ attemptId: a.id, admissionId: s.admission.id, admissionNo: s.admission.admissionNo, regNo, studentName: s.student.fullName, courseSlug: s.exam.courseSlug, passed: false, status: "SUBMITTED" });
        expect((await resultsOk(admin, { q: s.admission.admissionNo })).items.map((x) => x.attemptId)).toEqual([a.id]);
        expect((await resultsOk(admin, { q: regNo, passed: "false" })).items).toHaveLength(1);
        expect((await resultsOk(admin, { q: regNo, passed: "true" })).items).toHaveLength(0);
        expect((await resultsOk(admin, { q: regNo, status: "EXPIRED" })).items).toHaveLength(0);
        expect((await resultsOk(admin, { q: regNo, courseSlug: s.exam.courseSlug })).items).toHaveLength(1);
        const other = pickCourse([s.exam.courseSlug]);
        expect((await resultsOk(admin, { q: regNo, courseSlug: other })).items).toHaveLength(0);
        for (const bad of [{ passed: "maybe" }, { status: "IN_PROGRESS" }]) await expectApiError(await listResults(admin, bad), 422, "VALIDATION_FAILED");

        const d = await studentOk(admin, (await studentsOk(admin, { q: regNo })).items[0].id);
        expect(d.results.map((x) => x.attemptId)).toContain(a.id);

        const csv = await resultsCsv(admin, { q: regNo });
        expect(csv.status()).toBe(200);
        expectCsvHeaders(csv);
        expect((await csv.text())).toContain(regNo);
      } finally {
        await s.ctx.dispose();
      }
    });

    test("results / certificates filters are applied to every row; bogus status → 422", async ({ admin }) => {
      for (const passed of ["true", "false"] as const) {
        for (const r of (await resultsOk(admin, { passed, limit: 100 })).items) expect(String(r.passed)).toBe(passed);
      }
      for (const status of ["PENDING", "AVAILABLE", "REVOKED"] as const) {
        const page = await certificatesOk(admin, { status, limit: 100 });
        expectPaginated(page, 100);
        for (const c of page.items) expect(c.status).toBe(status);
      }
      await expectApiError(await listCertificatesAdmin(admin, { status: "BOGUS" }), 422, "VALIDATION_FAILED");
    });

    test("certificates: a pass appears as PENDING, found by cert no / Reg No / name", async ({ admin, playwright, request }) => {
      test.skip(!QA_DB_ENABLED, "needs QA_DB_URL (pass with the LOCAL answer key, TEST_PLAN §15)");
      test.setTimeout(120_000);
      const s = await passedStudent(playwright, request, admin, { tag: "p6-cert" });
      try {
        for (const q of [s.certificate.certNo, s.student.regNo, s.student.fullName]) {
          const rows = (await certificatesOk(admin, { q })).items;
          const row = rows.find((x) => x.id === s.certificate.id);
          expect(row, `q=${q}`).toBeTruthy();
          expect(row).toMatchObject({ status: "PENDING", certNo: s.certificate.certNo, regNo: s.student.regNo, studentName: s.student.fullName, admissionId: s.admission.id });
        }
        expect((await certificatesOk(admin, { q: s.student.regNo, status: "AVAILABLE" })).items).toHaveLength(0);
      } finally {
        await s.ctx.dispose();
      }
    });
  });

  /* ============================================================ enquiries */

  test.describe("enquiries", () => {
    test("a public enquiry is NEW; PATCH status → CONTACTED → CLOSED; filters; 422 / 404; audit", async ({ admin, request }) => {
      const { name, rows } = await newEnquiry(request, admin);
      expect(rows).toHaveLength(1);
      const e = rows[0];
      expect(e).toMatchObject({ name, phone: "9876543210", subject: ENQUIRY_SUBJECTS[3], status: "NEW" });
      const up = await okJson<typeof e>(await patchEnquiry(admin, e.id, { status: "CONTACTED" }), 200, "PATCH enquiry");
      expect(up.status).toBe("CONTACTED");
      expect(Date.parse(up.updatedAt)).toBeGreaterThanOrEqual(Date.parse(e.updatedAt));
      expect((await enquiriesOk(admin, { q: name, status: "CONTACTED" })).items).toHaveLength(1);
      expect((await enquiriesOk(admin, { q: name, status: "NEW" })).items).toHaveLength(0);
      expect((await okJson<typeof e>(await patchEnquiry(admin, e.id, { status: "CLOSED" }), 200, "PATCH enquiry")).status).toBe("CLOSED");
      await expectApiError(await patchEnquiry(admin, e.id, { status: "BOGUS" }), 422, "VALIDATION_FAILED");
      await expectApiError(await patchEnquiry(admin, e.id, {}), 422, "VALIDATION_FAILED");
      await expectApiError(await listEnquiries(admin, { status: "BOGUS" }), 422, "VALIDATION_FAILED");
      await expectAudit(admin, { action: /^enquiry\.update$/i, entityId: e.id, actorEmail: QA_ADMIN_EMAIL });
    });

    test("honeypot enquiry (website filled) is not saved", async ({ admin, request }) => {
      const { rows } = await newEnquiry(request, admin, { website: "http://spam.example" });
      expect(rows).toHaveLength(0);
    });

    test("STAFF can update an enquiry; the audit row names the staff email", async ({ admin, staff, request }) => {
      const { rows } = await newEnquiry(request, admin);
      expect((await patchEnquiry(staff.client, rows[0].id, { status: "CONTACTED" })).status()).toBe(200);
      await expectAudit(admin, { action: /^enquiry\.update$/i, entityId: rows[0].id, actorEmail: staff.email });
    });
  });

  /* ============================================================ stamp orders */

  test.describe("stamp orders", () => {
    const walk = async (admin: AuthClient, o: AdminStampOrderDto, steps: StampOrderStatus[]) => {
      let cur = (await stampOrdersOk(admin, { q: o.orderNo })).items[0].status;
      for (const to of steps) {
        const allowed = STAMP_ORDER_FLOW[cur].includes(to);
        const res = await patchStampOrder(admin, o.id, { status: to });
        if (allowed) {
          const body = await okJson<AdminStampOrderDto>(res, 200, `${cur} → ${to}`);
          expect(body.status).toBe(to);
          cur = to;
        } else {
          await expectApiError(res, 409, "CONFLICT");
        }
      }
      const now = (await stampOrdersOk(admin, { q: o.orderNo })).items[0];
      expect(now.status, "status after the walk").toBe(cur);
      return now;
    };

    test("NEW → CONFIRMED → READY → DELIVERED; every jump outside STAMP_ORDER_FLOW → 409; price", async ({ admin, request }) => {
      const o = await newStampOrder(request, admin);
      expect(o.status).toBe("NEW");
      expect(o.referenceImageUrl ?? null).toBeNull();
      expect(o.quantity).toBe(1);
      await walk(admin, o, ["READY", "DELIVERED", "CONFIRMED", "NEW"]);
      const cleared = await okJson<AdminStampOrderDto>(await patchStampOrder(admin, o.id, { price: null }), 200, "price null");
      expect(cleared.price ?? null).toBeNull();
      const priced = await okJson<AdminStampOrderDto>(await patchStampOrder(admin, o.id, { price: 450 }), 200, "price");
      expect(priced.price).toBe(450);
      expect(priced.status).toBe("CONFIRMED");
      for (const bad of [{ price: -1 }, { price: 100001 }, {}, { status: "LOST" }]) {
        await expectApiError(await patchStampOrder(admin, o.id, bad), 422, "VALIDATION_FAILED");
      }
      await walk(admin, o, ["DELIVERED", "READY", "CONFIRMED", "DELIVERED"]);
      // DELIVERED is final: every status (the same one included) → 409.
      for (const to of STAMP_STATUSES) await expectApiError(await patchStampOrder(admin, o.id, { status: to }), 409, "CONFLICT");
      expect((await stampOrdersOk(admin, { q: o.orderNo })).items[0]).toMatchObject({ status: "DELIVERED", price: 450 });
      await expectAudit(admin, { action: /stamp.?order\.update/i, entityId: o.id });
    });

    test("cancel from NEW and from READY; CANCELLED is final; status filter", async ({ admin, request }) => {
      const a = await newStampOrder(request, admin);
      await walk(admin, a, ["CANCELLED", "NEW", "CONFIRMED"]);
      const b = await newStampOrder(request, admin);
      await walk(admin, b, ["CONFIRMED", "READY", "CANCELLED", "DELIVERED"]);
      expect((await stampOrdersOk(admin, { q: a.orderNo, status: "CANCELLED" })).items).toHaveLength(1);
      expect((await stampOrdersOk(admin, { q: a.orderNo, status: "NEW" })).items).toHaveLength(0);
    });
  });

  /* ============================================================ notifications */

  test.describe("notifications", () => {
    test("STUDENT by Reg No: only that student gets it; history row; read one / read all; another student's ids ignored", async ({ admin, playwright, request }) => {
      const a = await newApiStudent(playwright, request, "p6-ntf-a");
      const b = await newApiStudent(playwright, request, "p6-ntf-b");
      try {
        const title = `QA note ${uniq()}`;
        const sent = await okJson<{ sent: number }>(
          await sendNotification(admin, { audience: "STUDENT", regNo: a.student.regNo.toLowerCase(), title, body: `${QA_TAG} body for A` }),
          201,
          "POST /admin/notifications",
        );
        expect(sent).toEqual({ sent: 1 });
        const la = await myNotificationsOk(a.client);
        expect(la.items.map((n) => n.title)).toContain(title);
        const mine = la.items.find((n) => n.title === title)!;
        expect(mine.readAt ?? null).toBeNull();
        expect(la.unread).toBe(la.items.filter((n) => !n.readAt).length);
        expect(((await (await a.client.dashboard()).json()) as DashboardDto).unreadNotifications).toBe(la.unread);
        const lb = await myNotificationsOk(b.client);
        expect(lb.items.map((n) => n.title)).not.toContain(title);

        const hist = await okJson<Paginated<AdminNotificationRowDto>>(await listSentNotifications(admin, { limit: 50 }), 200, "GET /admin/notifications");
        const row = hist.items.find((h) => h.title === title);
        expect(row).toMatchObject({ audience: "STUDENT", regNo: a.student.regNo, recipients: 1, studentName: a.student.fullName });

        // B tries to mark A's notification read → 200 but nothing changes for A.
        expect((await markRead(b.client, { ids: [mine.id] })).status()).toBe(200);
        expect((await myNotificationsOk(a.client)).items.find((n) => n.id === mine.id)!.readAt ?? null).toBeNull();

        // A marks it read.
        expect((await markRead(a.client, { ids: [mine.id] })).status()).toBe(200);
        const after = await myNotificationsOk(a.client);
        expect(after.items.find((n) => n.id === mine.id)!.readAt).toBeTruthy();
        expect(after.unread).toBe(la.unread - 1);

        // Validation and CSRF.
        for (const bad of [{}, { ids: [] }, { ids: ["not-a-uuid"] }, { ids: [mine.id], all: true }, { all: false }]) {
          await expectApiError(await markRead(a.client, bad), 422, "VALIDATION_FAILED");
        }
        await expectApiError(await markRead(a.client, { all: true }, { csrf: false }), 403, "CSRF_FAILED");

        // Read all.
        await okJson(await sendNotification(admin, { audience: "STUDENT", regNo: a.student.regNo, title: `${title} 2`, body: "second" }), 201, "second");
        expect((await myNotificationsOk(a.client)).unread).toBeGreaterThanOrEqual(1);
        expect((await markRead(a.client, { all: true })).status()).toBe(200);
        expect((await myNotificationsOk(a.client)).unread).toBe(0);
        expect(((await (await a.client.dashboard()).json()) as DashboardDto).unreadNotifications).toBe(0);

        const audit = await expectAudit(admin, { action: /^notification\.send$/i, actorEmail: QA_ADMIN_EMAIL });
        expect(JSON.stringify(audit.meta ?? {}), "audit meta never holds message bodies").not.toContain("body for A");
      } finally {
        await a.ctx.dispose();
        await b.ctx.dispose();
      }
    });

    test("ALL: one row per verified student (sent ≥ students before), both test students get it", async ({ admin, playwright, request }) => {
      const a = await newApiStudent(playwright, request, "p6-all-a");
      const b = await newApiStudent(playwright, request, "p6-all-b");
      try {
        const before = (await studentsOk(admin, { limit: 1 })).total;
        const title = `QA all ${uniq()}`;
        const { sent } = await okJson<{ sent: number }>(await sendNotification(admin, { audience: "ALL", title, body: `${QA_TAG} broadcast` }), 201, "ALL");
        expect(sent).toBeGreaterThanOrEqual(before);
        for (const s of [a, b]) expect((await myNotificationsOk(s.client)).items.map((n) => n.title)).toContain(title);
        const hist = await okJson<Paginated<AdminNotificationRowDto>>(await listSentNotifications(admin, { limit: 50 }), 200, "history");
        const rows = hist.items.filter((h) => h.title === title);
        expect(rows, "grouped: one history row per send").toHaveLength(1);
        expect(rows[0]).toMatchObject({ audience: "ALL", recipients: sent });
      } finally {
        await a.ctx.dispose();
        await b.ctx.dispose();
      }
    });

    test("send validation: STUDENT without Reg No, short title / body → 422 fields; unknown Reg No → 404; STAFF may send", async ({ admin, staff, apiStudent }) => {
      const e1 = await expectApiError(await sendNotification(admin, { audience: "STUDENT", title: "Hello", body: "Body text" }), 422, "VALIDATION_FAILED");
      expect(Object.keys(e1.error.fields ?? {})).toContain("regNo");
      const e2 = await expectApiError(await sendNotification(admin, { audience: "ALL", title: "Hi", body: "B" }), 422, "VALIDATION_FAILED");
      expect(Object.keys(e2.error.fields ?? {})).toEqual(expect.arrayContaining(["title", "body"]));
      await expectApiError(await sendNotification(admin, { audience: "EVERYONE", title: "Hello", body: "Body text" }), 422, "VALIDATION_FAILED");
      await expectApiError(await sendNotification(admin, { audience: "STUDENT", regNo: "VCS00-999999", title: "Hello", body: "Body text" }), [404, 422]);
      await expectApiError(await sendNotification(admin, { audience: "ALL", title: "Hello", body: "Body" }, { csrf: false }), 403, "CSRF_FAILED");
      const ok = await sendNotification(staff.client, { audience: "STUDENT", regNo: apiStudent.student.regNo, title: `QA staff ${uniq()}`, body: "From staff" });
      expect(ok.status(), await ok.text()).toBe(201);
    });

    test("anonymous /me/notifications → 401", async ({ playwright }) => {
      const ctx = await playwright.request.newContext();
      try {
        await expectApiError(await ctx.get(api("/me/notifications")), 401, "UNAUTHENTICATED");
        await expectApiError(await ctx.fetch(api("/me/notifications/read"), { method: "POST", headers: await csrfHeaders(ctx), data: { all: true } }), 401, "UNAUTHENTICATED");
      } finally {
        await ctx.dispose();
      }
    });
  });

  /* ============================================================ courses + exams + questions */

  test.describe("courses and exam settings", () => {
    test("create → exam created, on public GET /courses at once; duplicate slug 409; update; deactivate hides it", async ({ admin, request }) => {
      const input = newCourse();
      cleanupCourses.add(input.slug);
      const c = await okJson<AdminCourseDto>(await createCourse(admin, input), 201, "POST /admin/courses");
      expect(c).toMatchObject({ slug: input.slug, name: input.name, nameHi: input.nameHi, category: input.category, durationMonths: 3, fee: 1234, isActive: true, admissions: 0 });
      expect(typeof c.examId).toBe("string");
      expect((await coursesOk(admin)).map((x) => x.slug)).toContain(input.slug);
      const exam = (await examsOk(admin)).find((e) => e.courseSlug === input.slug);
      expect(exam).toMatchObject({ id: c.examId, courseName: input.name, activeQuestions: 0, totalQuestions: 0, attempts: 0 });
      expect((await statsOk(admin)).content.examsWithoutQuestions).toBeGreaterThanOrEqual(1);

      const pub = listItems<{ slug: string }>(await (await request.get(api("/courses"))).json());
      expect(pub.map((x) => x.slug), "public GET /courses lists the new course (API is not cached)").toContain(input.slug);
      expect((await request.get(api(`/courses/${input.slug}`))).status()).toBe(200);

      await expectApiError(await createCourse(admin, newCourse({ slug: input.slug })), 409, "CONFLICT");
      await expectApiError(await createCourse(admin, newCourse({ slug: input.slug.toUpperCase() })), 409, "CONFLICT");
      const bad = await expectApiError(await createCourse(admin, newCourse({ slug: "Bad Slug!" })), 422, "VALIDATION_FAILED");
      expect(Object.keys(bad.error.fields ?? {})).toContain("slug");
      await expectApiError(await createCourse(admin, { ...newCourse(), name: "" }), 422, "VALIDATION_FAILED");
      await expectAudit(admin, { action: /^course\.create$/i, entityId: [c.id, c.slug], actorEmail: QA_ADMIN_EMAIL });

      const up = await okJson<AdminCourseDto>(await patchCourse(admin, input.slug, { name: `${input.name} v2`, fee: 2000 }), 200, "PATCH course");
      expect(up).toMatchObject({ slug: input.slug, name: `${input.name} v2`, fee: 2000 });
      const pubOne = (await (await request.get(api(`/courses/${input.slug}`))).json()) as { name: string; fee: number };
      expect(pubOne).toMatchObject({ name: `${input.name} v2`, fee: 2000 });
      const slugTry = await patchCourse(admin, input.slug, { slug: "qa-renamed-slug" });
      expect([200, 422]).toContain(slugTry.status());
      expect((await coursesOk(admin)).some((x) => x.slug === "qa-renamed-slug"), "slug not editable").toBe(false);
      await expectAudit(admin, { action: /^course\.update$/i, entityId: [c.id, c.slug] });

      expect((await okJson<AdminCourseDto>(await patchCourse(admin, input.slug, { isActive: false }), 200, "deactivate")).isActive).toBe(false);
      const pub2 = listItems<{ slug: string }>(await (await request.get(api("/courses"))).json());
      expect(pub2.map((x) => x.slug), "deactivated course hidden from the public list").not.toContain(input.slug);
      expect((await request.get(api(`/courses/${input.slug}`))).status()).toBe(404);
      expect((await coursesOk(admin)).find((x) => x.slug === input.slug)?.isActive, "admin list keeps inactive courses").toBe(false);
      await expectApiError(await patchCourse(admin, "qa-no-such-course-zz", { name: "x y z" }), 404, "NOT_FOUND");
    });

    test("exam settings: PATCH duration / count / pass mark / active; validation 422; unknown 404", async ({ admin }) => {
      const c = await createCourseOk(admin);
      const e = await okJson(await patchExam(admin, c.examId!, { durationMin: 20, questionCount: 5, passPercent: 50, isActive: true }), 200, "PATCH exam");
      expect(e).toMatchObject({ id: c.examId, durationMin: 20, questionCount: 5, passPercent: 50, isActive: true });
      expect((await examsOk(admin)).find((x) => x.id === c.examId)).toMatchObject({ durationMin: 20, questionCount: 5, passPercent: 50 });
      for (const bad of [{ passPercent: 0 }, { passPercent: 101 }, { durationMin: 181 }, { questionCount: 0 }, { isActive: "yes" }]) {
        await expectApiError(await patchExam(admin, c.examId!, bad), 422, "VALIDATION_FAILED");
      }
      await expectAudit(admin, { action: /^exam\.update$/i, entityId: c.examId });
      await patchCourse(admin, c.slug, { isActive: false });
    });
  });

  test.describe("questions", () => {
    test("CRUD: create (correctIndex, used 0), search, switch off, delete never-used → 200; validation", async ({ admin }) => {
      const c = await createCourseOk(admin);
      const examId = c.examId!;
      const q = newQuestion();
      const made = await okJson<AdminQuestionDto>(await createQuestion(admin, examId, q), 201, "POST question");
      expect(made).toMatchObject({ examId, text: q.text, textHi: q.textHi, options: q.options, correctIndex: 1, isActive: true, used: 0 });
      const list = await questionsOk(admin, examId);
      expect(list.items.map((x) => x.id)).toContain(made.id);
      expect((await questionsOk(admin, examId, { q: q.text.slice(-10) })).items.map((x) => x.id)).toContain(made.id);
      expect((await examsOk(admin)).find((x) => x.id === examId)).toMatchObject({ activeQuestions: 1, totalQuestions: 1 });

      const edited = await okJson<AdminQuestionDto>(await patchQuestion(admin, made.id, { text: `${q.text} (edited)` }), 200, "PATCH question");
      expect(edited.text).toBe(`${q.text} (edited)`);
      expect((await okJson<AdminQuestionDto>(await patchQuestion(admin, made.id, { isActive: false }), 200, "off")).isActive).toBe(false);
      expect((await questionsOk(admin, examId, { active: "false" })).items.map((x) => x.id)).toContain(made.id);
      expect((await questionsOk(admin, examId, { active: "true" })).items.map((x) => x.id)).not.toContain(made.id);

      for (const [bad, field] of [
        [{ ...q, options: ["a", "b", "c"] }, "options"],
        [{ ...q, options: ["Same", "same", "c", "d"] }, "options"],
        [{ ...q, correctIndex: 4 }, "correctIndex"],
        [{ ...q, text: "" }, "text"],
      ] as const) {
        const e = await expectApiError(await createQuestion(admin, examId, bad), 422, "VALIDATION_FAILED");
        expect(Object.keys(e.error.fields ?? {}).join(","), JSON.stringify(bad)).toContain(field);
      }

      expect(await okJson(await deleteQuestion(admin, made.id), 200, "DELETE never-used")).toEqual({ ok: true });
      expect((await questionsOk(admin, examId)).items.map((x) => x.id)).not.toContain(made.id);
      await expectApiError(await deleteQuestion(admin, made.id), 404, "NOT_FOUND");
      await expectAudit(admin, { action: /^question\.delete$/i, entityId: made.id });
      await patchCourse(admin, c.slug, { isActive: false });
    });

    test("a question drawn in an attempt cannot be deleted (409), only switched off", async ({ admin, apiStudent }) => {
      test.setTimeout(90_000);
      const c = await createCourseOk(admin);
      const examId = c.examId!;
      await okJson(await patchExam(admin, examId, { isActive: true, questionCount: 1 }), 200, "exam on");
      const made = await okJson<AdminQuestionDto>(await createQuestion(admin, examId, newQuestion()), 201, "POST question");
      const adm = await approveOk(admin, (await applyOk(apiStudent.client, { courseSlug: c.slug })).id);
      const attempt = await startOk(apiStudent.client, examId);
      expect(attempt.questions.map((x) => x.id)).toEqual([made.id]);
      expect((await questionsOk(admin, examId)).items.find((x) => x.id === made.id)!.used).toBeGreaterThanOrEqual(1);
      const e = await expectApiError(await deleteQuestion(admin, made.id), 409, "CONFLICT");
      expect(e.error.message).toMatch(/switch it off/i);
      expect((await okJson<AdminQuestionDto>(await patchQuestion(admin, made.id, { isActive: false }), 200, "off")).isActive).toBe(false);
      expect(adm.status).toBe("APPROVED");
      await submit(apiStudent.client, attempt.id, { answers: nullAnswers(attempt) });
      await patchCourse(admin, c.slug, { isActive: false });
    });
  });

  test.describe("CSV question import / export", () => {
    test.describe.configure({ mode: "serial" });
    let course: AdminCourseDto;
    let examId: string;
    const tag = uniq();
    const three = [qRow(`${tag}-1`), qRow(`${tag}-2`, { correct: "D", text_hi: "" }), qRow(`${tag}-3`, { correct: "A" })];
    const total = async (admin: AuthClient) => (await questionsOk(admin, examId)).total;

    test.beforeAll(async ({ admin }) => {
      course = await createCourseOk(admin);
      examId = course.examId!;
    });
    test.afterAll(async ({ admin }) => {
      if (course) await patchCourse(admin, course.slug, { isActive: false });
    });

    test("dry run → 200 preview, counts, nothing saved", async ({ admin }) => {
      const res = await importQuestions(admin, examId, csvFile(questionCsv(three)), { dryRun: true });
      const r = await okJson<QuestionImportResultDto>(res, 200, "import dryRun");
      expect(r).toMatchObject({ dryRun: true, rows: 3, added: 3, skippedDuplicates: 0 });
      expect(r.preview).toHaveLength(3);
      expect(r.preview[0]).toEqual({ text: three[0].text, options: [three[0].option_a, three[0].option_b, three[0].option_c, three[0].option_d], correctIndex: 1 });
      expect(r.preview[1].correctIndex).toBe(3);
      expect(await total(admin)).toBe(0);
    });

    test("commit → 201, saved in one go (correct letter → index, Hindi kept); audited with counts", async ({ admin }) => {
      const r = await okJson<QuestionImportResultDto>(await importQuestions(admin, examId, csvFile(questionCsv(three))), 201, "import");
      expect(r).toMatchObject({ dryRun: false, rows: 3, added: 3, skippedDuplicates: 0 });
      const items = (await questionsOk(admin, examId)).items;
      expect(items).toHaveLength(3);
      const first = items.find((q) => q.text === three[0].text)!;
      expect(first).toMatchObject({ textHi: three[0].text_hi, correctIndex: letterIndex(three[0].correct), isActive: true, used: 0 });
      expect(items.find((q) => q.text === three[1].text)!.correctIndex).toBe(3);
      await expectAudit(admin, { action: /^question\.import$/i, metaIncludes: "3" });
    });

    test("duplicates (already in the exam, or repeated in the file, any case) are skipped", async ({ admin }) => {
      const fresh = qRow(`${tag}-4`);
      const file = questionCsv([...three, fresh, { ...fresh, text: `  ${fresh.text.toUpperCase()}  ` }, { ...three[0], text: three[0].text.toLowerCase() }]);
      const dry = await okJson<QuestionImportResultDto>(await importQuestions(admin, examId, csvFile(file), { dryRun: true }), 200, "dry");
      expect(dry).toMatchObject({ rows: 6, added: 1, skippedDuplicates: 5 });
      const r = await okJson<QuestionImportResultDto>(await importQuestions(admin, examId, csvFile(file)), 201, "commit");
      expect(r).toMatchObject({ added: 1, skippedDuplicates: 5 });
      expect(await total(admin)).toBe(4);
    });

    test("any bad row → 422 with 'row N' fields and NOTHING saved (good rows included)", async ({ admin }) => {
      const good = qRow(`${tag}-ok`);
      const file = questionCsv([good, qRow(`${tag}-bad1`, { correct: "E" }), qRow(`${tag}-ok2`), qRow(`${tag}-bad2`, { option_b: "" })]);
      for (const dryRun of [true, false]) {
        const e = await expectApiError(await importQuestions(admin, examId, csvFile(file), { dryRun }), 422, "VALIDATION_FAILED");
        const keys = Object.keys(e.error.fields ?? {}).sort();
        for (const k of keys) expect(k).toMatch(/^row \d+$/);
        // Header counted as row 1 (file lines 3 and 5), or data rows 2 and 4.
        expect([["row 3", "row 5"], ["row 2", "row 4"]], `fields: ${JSON.stringify(e.error.fields)}`).toContainEqual(keys);
      }
      expect(await total(admin)).toBe(4);
      expect((await questionsOk(admin, examId, { q: good.text })).items).toHaveLength(0);
    });

    test("UTF-8 BOM, CRLF, quoted commas, quotes and newlines are parsed", async ({ admin }) => {
      const tricky = qRow(`${tag}-q`, {
        text: `${QA_TAG} Which is right, "this" or that? ${tag}`,
        option_a: "1, 2, 3",
        option_b: 'He said "hi"',
        option_c: "line one\nline two",
        option_d: "plain",
        correct: "C",
      });
      const file = questionCsv([tricky], { bom: true, eol: "\r\n" });
      expect(file.startsWith(UTF8_BOM)).toBe(true);
      const dry = await okJson<QuestionImportResultDto>(await importQuestions(admin, examId, csvFile(file), { dryRun: true }), 200, "dry");
      expect(dry).toMatchObject({ rows: 1, added: 1 });
      const norm = (x: string) => x.replace(/\s+/g, " ").trim();
      expect(norm(dry.preview[0].text)).toBe(norm(tricky.text));
      expect(dry.preview[0].options.map(norm)).toEqual([tricky.option_a, tricky.option_b, tricky.option_c, tricky.option_d].map(norm));
      expect(dry.preview[0].correctIndex).toBe(2);
      await okJson(await importQuestions(admin, examId, csvFile(file)), 201, "commit");
      const q = (await questionsOk(admin, examId)).items.find((x) => norm(x.text) === norm(tricky.text));
      expect(q, "tricky question saved").toBeTruthy();
      expect(q!.options[0]).toBe("1, 2, 3");
      expect(q!.options[1]).toBe('He said "hi"');
    });

    test(`more than ${CSV_MAX_ROWS} rows, no header, wrong header, not a CSV → 4xx, nothing saved`, async ({ admin }) => {
      const before = await total(admin);
      const many = Array.from({ length: CSV_MAX_ROWS + 1 }, (_, i) => qRow(`${tag}-m${i}`));
      await expectApiError(await importQuestions(admin, examId, csvFile(questionCsv(many)), { dryRun: true }), 422, "VALIDATION_FAILED");
      await expectApiError(await importQuestions(admin, examId, csvFile(questionCsv(many))), 422, "VALIDATION_FAILED");
      await expectApiError(await importQuestions(admin, examId, csvFile(questionCsv([qRow(`${tag}-nh`)], { header: false }))), 422, "VALIDATION_FAILED");
      const wrongHeader = "question,a,b,c,d,answer\r\nWhat?,1,2,3,4,A\r\n";
      await expectApiError(await importQuestions(admin, examId, csvFile(wrongHeader)), 422, "VALIDATION_FAILED");
      const png = await importQuestions(admin, examId, { name: "q.png", mimeType: "image/png", buffer: TINY_PNG });
      await expectApiError(png, [415, 422]);
      expect(await total(admin)).toBe(before);
    });

    test("export: text/csv attachment no-store, same columns, round-trips (import dry run → 0 added, all duplicates)", async ({ admin }) => {
      const res = await exportQuestions(admin, examId);
      expect(res.status(), await res.text()).toBe(200);
      expectCsvHeaders(res);
      const rows = parseCsv((await res.body()).toString("utf8"));
      expect(rows[0]).toEqual([...QUESTION_CSV_COLUMNS]);
      const n = await total(admin);
      expect(rows.length - 1).toBe(n);
      for (const r of rows.slice(1)) expect("ABCD").toContain(r[6]);
      const back = await okJson<QuestionImportResultDto>(
        await importQuestions(admin, examId, { name: "export.csv", mimeType: "text/csv", buffer: await res.body() }, { dryRun: true }),
        200,
        "re-import export",
      );
      expect(back).toMatchObject({ rows: n, added: 0, skippedDuplicates: n });
    });

    test("export escapes cells starting with = + - @ (CSV injection)", async ({ admin }) => {
      const text = `=HYPERLINK("http://qa.invalid","x") ${tag}`;
      await okJson(await createQuestion(admin, examId, { text, options: ["+1+1", "-2", "@SUM(A1)", "plain"], correctIndex: 3 }), 201, "formula question");
      const rows = parseCsv((await (await exportQuestions(admin, examId)).body()).toString("utf8"));
      const row = rows.find((r) => r[0].includes("HYPERLINK"));
      expect(row, "formula question exported").toBeTruthy();
      for (const cell of [row![0], row![2], row![3], row![4]]) expect(cell, `cell ${JSON.stringify(cell)}`).not.toMatch(/^[=+\-@\t\r]/);
    });
  });

  /* ============================================================ Janseva + stamp types */

  test.describe("Janseva services and stamp types", () => {
    test("Janseva: create / duplicate slug 409 / public list / update / deactivate hides it", async ({ admin, request }) => {
      const slug = qaSlug("js");
      const input = { slug, group: "qa", groupName: "QA Group", groupNameHi: "क्यूए", name: `QA Service ${slug.slice(-5)}`, nameHi: "सेवा", description: `${QA_TAG} service`, sort: 999 };
      const made = await okJson<AdminJansevaServiceDto>(await createJanseva(admin, input), 201, "POST janseva");
      cleanupJanseva.add(made.id);
      try {
        expect(made).toMatchObject({ slug, name: input.name, isActive: true });
        await expectApiError(await createJanseva(admin, input), 409, "CONFLICT");
        await expectApiError(await createJanseva(admin, { ...input, slug: qaSlug("js"), name: "" }), 422, "VALIDATION_FAILED");
        const pub = (await (await request.get(api("/janseva-services"))).json()) as { slug: string }[];
        expect(pub.map((x) => x.slug)).toContain(slug);
        expect((await okJson<AdminJansevaServiceDto>(await patchJanseva(admin, made.id, { description: `${QA_TAG} updated` }), 200, "PATCH")).description).toBe(`${QA_TAG} updated`);
        expect((await okJson<AdminJansevaServiceDto>(await patchJanseva(admin, made.id, { isActive: false }), 200, "off")).isActive).toBe(false);
        const pub2 = (await (await request.get(api("/janseva-services"))).json()) as { slug: string }[];
        expect(pub2.map((x) => x.slug)).not.toContain(slug);
        await expectAudit(admin, { action: /^janseva/i, entityId: made.id });
      } finally {
        await patchJanseva(admin, made.id, { isActive: false });
      }
    });

    test("stamp types: create / duplicate name 409 / public list / update price / deactivate hides it", async ({ admin, request }) => {
      const name = `QA Stamp ${uniq()}`;
      const input = { name, size: "40 x 20 mm", price: 333, description: `${QA_TAG} stamp`, sort: 999 };
      const made = await okJson<AdminStampTypeDto>(await createStampType(admin, input), 201, "POST stamp type");
      cleanupStampTypes.add(made.id);
      try {
        expect(made).toMatchObject({ name, price: 333, isActive: true });
        await expectApiError(await createStampType(admin, input), 409, "CONFLICT");
        await expectApiError(await createStampType(admin, { ...input, name: `QA x ${uniq()}`, price: -5 }), 422, "VALIDATION_FAILED");
        const pub = (await (await request.get(api("/stamp-types"))).json()) as { id: string; name: string }[];
        expect(pub.map((x) => x.name)).toContain(name);
        expect((await okJson<AdminStampTypeDto>(await patchStampType(admin, made.id, { price: 444 }), 200, "PATCH")).price).toBe(444);
        expect((await okJson<AdminStampTypeDto>(await patchStampType(admin, made.id, { isActive: false }), 200, "off")).isActive).toBe(false);
        const pub2 = (await (await request.get(api("/stamp-types"))).json()) as { name: string }[];
        expect(pub2.map((x) => x.name)).not.toContain(name);
        await expectAudit(admin, { action: /^stamp.?type\./i, entityId: made.id });
      } finally {
        await patchStampType(admin, made.id, { isActive: false });
      }
    });
  });

  /* ============================================================ gallery */

  test.describe("gallery", () => {
    test("upload a tiny PNG → public list; update caption; 413 / 415 / 422; delete removes it (file too)", async ({ admin, request }) => {
      test.skip(!(await filesLocal(request)), FILES_LOCAL_SKIP_REASON);
      const caption = `QA image ${uniq()}`;
      const img = { name: "qa.png", mimeType: "image/png", buffer: TINY_PNG };
      const made = await okJson<AdminGalleryImageDto>(await uploadGallery(admin, img, { caption, captionHi: "चित्र", sort: "999" }), 201, "POST gallery");
      let deleted = false;
      try {
        expect(made).toMatchObject({ caption, sort: 999 });
        expect(made.url).toMatch(/^(https?:\/\/|\/|memory:\/\/)/);
        const pub = (await (await request.get(api("/gallery"))).json()) as { id: string }[];
        expect(pub.map((x) => x.id)).toContain(made.id);
        expect((await okJson<AdminGalleryImageDto>(await patchGallery(admin, made.id, { caption: `${caption} v2` }), 200, "PATCH")).caption).toBe(`${caption} v2`);

        await expectApiError(await uploadGallery(admin, { name: "evil.png", mimeType: "image/png", buffer: FAKE_EXE }, { caption }), 415);
        await expectApiError(await uploadGallery(admin, { name: "big.png", mimeType: "image/png", buffer: oversizePng() }, { caption }), 413);
        await expectApiError(await uploadGallery(admin, img, { caption: "" }), 422, "VALIDATION_FAILED");

        const fileUrl = made.url.startsWith("/") ? new URL(made.url, api("/")).toString() : made.url;
        const fetchable = /^https?:\/\//.test(fileUrl);
        const before = fetchable ? await request.get(fileUrl) : null;
        expect(await okJson(await deleteGallery(admin, made.id), 200, "DELETE gallery")).toEqual({ ok: true });
        deleted = true;
        expect((await (await request.get(api("/gallery"))).json() as { id: string }[]).map((x) => x.id)).not.toContain(made.id);
        expect(((await okJson<AdminGalleryImageDto[]>(await listGallery(admin), 200, "list")) ?? []).map((x) => x.id)).not.toContain(made.id);
        await expectApiError(await deleteGallery(admin, made.id), 404, "NOT_FOUND");
        if (before?.status() === 200) expect((await request.get(fileUrl)).status(), "stored file removed").not.toBe(200);
        else test.info().annotations.push({ type: "note", description: `image URL not fetchable before delete (${before?.status() ?? "in-memory store"}): file removal not checked` });
        await expectAudit(admin, { action: /^gallery/i, entityId: made.id });
      } finally {
        if (!deleted) await deleteGallery(admin, made.id);
      }
    });
  });

  /* ============================================================ settings */

  test.describe("settings", () => {
    test("bank: PUT shows it on the admission detail, DELETE hides it; validation; restored", async ({ admin, apiStudent }) => {
      const before = (await settingsOk(admin)).bank;
      const a = await applyOk(apiStudent.client, { courseSlug: pickCourse() });
      try {
        const put = await okJson<AdminSettingsDto>(await putBank(admin, { ...SAMPLE_BANK, ifsc: SAMPLE_BANK.ifsc.toLowerCase() }), 200, "PUT bank");
        expect(put.bank).toEqual(SAMPLE_BANK);
        expect(put.updatedAt.bank).toBeTruthy();
        const d1 = (await (await myAdmission(apiStudent.client, a.id)).json()) as AdmissionDetailDto;
        expect(d1.bank).toEqual(SAMPLE_BANK);
        for (const [bad, f] of [
          [{ ...SAMPLE_BANK, ifsc: "BAD" }, "ifsc"],
          [{ ...SAMPLE_BANK, accountNo: "12ab" }, "accountNo"],
          [{ ...SAMPLE_BANK, upiId: "nope" }, "upiId"],
        ] as const) {
          const e = await expectApiError(await putBank(admin, bad), 422, "VALIDATION_FAILED");
          expect(Object.keys(e.error.fields ?? {})).toContain(f);
        }
        const del = await okJson<AdminSettingsDto>(await deleteBank(admin), 200, "DELETE bank");
        expect(del.bank ?? null).toBeNull();
        const d2 = (await (await myAdmission(apiStudent.client, a.id)).json()) as AdmissionDetailDto;
        expect(d2.bank ?? null).toBeNull();
        await expectAudit(admin, { action: /^settings?\./i });
      } finally {
        if (before) await putBank(admin, before);
        else await deleteBank(admin);
      }
      expect(JSON.stringify((await settingsOk(admin)).bank ?? null)).toBe(JSON.stringify(before ?? null));
    });

    test("contact: PUT is reflected by GET /settings/public; validation; restored", async ({ admin, request }) => {
      const before = (await settingsOk(admin)).contact as ContactSettingsDto;
      expect(before.phones.length).toBeGreaterThanOrEqual(1);
      const marker = `QA hours ${uniq()}`;
      try {
        const next: ContactSettingsDto = { ...before, hours: { short: marker, long: `${marker} long` } };
        const put = await okJson<AdminSettingsDto>(await putContact(admin, next), 200, "PUT contact");
        expect(put.contact.hours.short).toBe(marker);
        const pub = await (await request.get(api("/settings/public"))).text();
        expect(pub, "GET /settings/public shows the new hours").toContain(marker);
        for (const bad of [
          { ...before, phones: ["12345"] },
          { ...before, phones: [] },
          { ...before, phones: ["9876543210", "9876543211", "9876543212", "9876543213"] },
          { ...before, whatsapp: "abc" },
          { ...before, address: { ...before.address, pincode: "000000" } },
        ]) {
          await expectApiError(await putContact(admin, bad), 422, "VALIDATION_FAILED");
        }
      } finally {
        await putContact(admin, before);
      }
      const restored = (await settingsOk(admin)).contact;
      expect(restored.hours).toEqual(before.hours);
      expect((await (await request.get(api("/settings/public"))).text())).not.toContain(marker);
    });

    test("GET /admin/settings has no secrets", async ({ admin }) => {
      expectNoSecrets(await (await getSettings(admin)).text(), "GET /admin/settings");
    });
  });

  /* ============================================================ users */

  test.describe("users", () => {
    test("create / duplicate 409 / validation; role change and password reset end the user's sessions; delete", async ({ admin, playwright }) => {
      const email = staffEmail();
      const password = staffPassword();
      const made = await okJson<AdminUserDto>(await createUser(admin, { email, role: "STAFF", password }), 201, "POST user");
      let gone = false;
      try {
        expect(made).toMatchObject({ email, role: "STAFF", isMe: false, locked: false });
        await expectApiError(await createUser(admin, { email: email.toUpperCase(), role: "STAFF", password }), 409, "CONFLICT");
        const e1 = await expectApiError(await createUser(admin, { email: staffEmail(), role: "STAFF", password: "short" }), 422, "VALIDATION_FAILED");
        expect(Object.keys(e1.error.fields ?? {})).toContain("password");
        await expectApiError(await createUser(admin, { email: staffEmail(), role: "STUDENT", password }), 422, "VALIDATION_FAILED");
        const users = await usersOk(admin);
        for (const u of users) expect(["STAFF", "ADMIN"]).toContain(u.role);
        expect(users.find((u) => u.id === made.id)).toMatchObject({ email, role: "STAFF" });
        expect(users.filter((u) => u.isMe).map((u) => u.email.toLowerCase())).toEqual([QA_ADMIN_EMAIL.toLowerCase()]);
        const audit = await expectAudit(admin, { action: /^user\.create$/i, entityId: made.id, actorEmail: QA_ADMIN_EMAIL });
        expect(JSON.stringify(audit.meta ?? {}), "audit meta never holds the password").not.toContain(password);

        const ctx = await playwright.request.newContext();
        try {
          const u = new AuthClient(ctx);
          expect((await u.login(email, password)).status()).toBe(200);
          expect((await meOk(u)).role).toBe("STAFF");
          expect((await okJson<AdminUserDto>(await patchUser(admin, made.id, { role: "ADMIN" }), 200, "role")).role).toBe("ADMIN");
          expect((await u.me()).status(), "role change ends the user's sessions").toBe(401);
          expect((await u.login(email, password)).status()).toBe(200);
          expect((await meOk(u)).role).toBe("ADMIN");
          const next = staffPassword();
          expect((await patchUser(admin, made.id, { newPassword: next })).status()).toBe(200);
          expect((await u.me()).status(), "password reset ends the user's sessions").toBe(401);
          expect((await u.login(email, password)).status(), "old password refused").toBe(401);
          expect((await u.login(email, next)).status()).toBe(200);
          const a2 = await expectAudit(admin, { action: /^user\.update$/i, entityId: made.id });
          expect(JSON.stringify(a2.meta ?? {})).not.toContain(next);
          await expectApiError(await patchUser(admin, made.id, {}), 422, "VALIDATION_FAILED");
          await expectApiError(await patchUser(admin, made.id, { newPassword: "short" }), 422, "VALIDATION_FAILED");

          expect(await okJson(await deleteUser(admin, made.id), 200, "DELETE user")).toEqual({ ok: true });
          gone = true;
          expect((await u.me()).status(), "delete ends the user's sessions").toBe(401);
          expect((await u.login(email, next)).status(), "deleted user cannot log in").toBe(401);
          expect((await usersOk(admin)).map((x) => x.id)).not.toContain(made.id);
          await expectApiError(await deleteUser(admin, made.id), 404, "NOT_FOUND");
        } finally {
          await ctx.dispose();
        }
      } finally {
        if (!gone) await deleteUser(admin, made.id);
      }
    });

    test("self rules: own role change / self delete → 409; with one ADMIN the last-admin rule also answers 409", async ({ admin }) => {
      const me = await meOk(admin);
      const users = await usersOk(admin);
      expect(users.find((u) => u.isMe)?.id).toBe(me.id);
      await expectApiError(await patchUser(admin, me.id, { role: "STAFF" }), 409, "CONFLICT");
      await expectApiError(await deleteUser(admin, me.id), 409, "CONFLICT");
      expect((await meOk(admin)).role, "still ADMIN, session intact").toBe("ADMIN");
      if (users.filter((u) => u.role === "ADMIN").length === 1) {
        test.info().annotations.push({ type: "note", description: "only one ADMIN: the self 409s above are also the last-admin rule" });
      }
    });

    test("audit rows of a deleted user keep no actor email", async ({ admin, playwright, request }) => {
      const tmp = await createStaffUser(playwright, admin, "STAFF");
      const { rows } = await newEnquiry(request, admin);
      expect((await patchEnquiry(tmp.client, rows[0].id, { status: "CONTACTED" })).status()).toBe(200);
      await expectAudit(admin, { action: /^enquiry\.update$/i, entityId: rows[0].id, actorEmail: tmp.email });
      await removeStaffUser(admin, tmp);
      await expectAudit(admin, { action: /^enquiry\.update$/i, entityId: rows[0].id, actorEmail: null });
    });
  });

  /* ============================================================ audit log */

  test.describe("audit log", () => {
    test("newest first; filters action / entity / actorId / from-to; validation 422", async ({ admin, request }) => {
      const { rows } = await newEnquiry(request, admin);
      await okJson(await patchEnquiry(admin, rows[0].id, { status: "CLOSED" }), 200, "PATCH");
      const row = await expectAudit(admin, { action: /^enquiry\.update$/i, entityId: rows[0].id, actorEmail: QA_ADMIN_EMAIL });

      const all = await auditOk(admin);
      expectPaginated(all, 50);
      for (let i = 1; i < all.items.length; i++) expect(Date.parse(all.items[i - 1].createdAt)).toBeGreaterThanOrEqual(Date.parse(all.items[i].createdAt));
      for (const r of (await auditOk(admin, { action: row.action, limit: 100 })).items) expect(r.action).toBe(row.action);
      for (const r of (await auditOk(admin, { entity: row.entity, limit: 100 })).items) expect(r.entity).toBe(row.entity);
      const me = await meOk(admin);
      for (const r of (await auditOk(admin, { actorId: me.id, limit: 100 })).items) expect((r.actorEmail ?? "").toLowerCase()).toBe(QA_ADMIN_EMAIL.toLowerCase());
      const today = new Date().toISOString().slice(0, 10);
      expect((await auditOk(admin, { action: row.action, from: today, to: today, limit: 100 })).items.map((r) => r.id)).toContain(row.id);
      expect((await auditOk(admin, { action: row.action, to: "2000-01-01" })).items).toHaveLength(0);
      for (const bad of [{ actorId: "not-a-uuid" }, { from: "2026-13-45" }, { limit: 101 }, { page: 0 }]) {
        await expectApiError(await listAuditLogs(admin, bad), 422, "VALIDATION_FAILED");
      }
      expectNoSecrets(await (await listAuditLogs(admin, { limit: 100 })).text(), "GET /admin/audit-logs");
    });
  });

  /* ============================================================ no secrets in any admin read */

  test("no admin GET body contains Aadhaar ciphertext / hashes / password hashes", async ({ admin }) => {
    for (const path of ["/admin/stats", "/admin/students", "/admin/results", "/admin/certificates", "/admin/enquiries", "/admin/stamp-orders", "/admin/notifications", "/admin/users", "/admin/settings", "/admin/courses", "/admin/exams"]) {
      const res = await admin.request.get(admin.url(path));
      expect(res.status(), path).toBe(200);
      expectNoSecrets(await res.text(), path);
    }
  });
});

