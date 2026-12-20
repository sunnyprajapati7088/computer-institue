import type { APIResponse } from "@playwright/test";
import {
  CSRF_HEADER,
  SESSION_COOKIE,
  type AdmissionDetailDto,
  type AdmissionDto,
  type DashboardDto,
} from "@vc/shared";
import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, WRITES_SKIP_REASON, api } from "../support/env";
import { FAKE_EXE, FAKE_HTML, QA_TAG, TINY_PNG, csrfHeaders, oversizePng } from "../support/phase1";
import { mailCount, maskedAadhaar } from "../support/phase2";
import {
  ADMISSION_NO_RE,
  PNG_SIGNATURE,
  UNKNOWN_COURSE,
  adminDetail,
  adminList,
  adminRows,
  applyOk,
  applyViaApi,
  approve,
  approveOk,
  courseBySlug,
  expect,
  expectAdmissionDto,
  expectError,
  expectNoFullAadhaar,
  kolkataYear,
  myAdmission,
  myAdmissionList,
  newApiStudent,
  pickCourse,
  qualificationText,
  reject,
  rejectOk,
  test,
} from "../support/phase3";

/**
 * Phase 3 admissions API: contract + security (PROJECT_PLAN §1.2, §3.3, §5 row 3; packages/shared api.ts
 * "Phase 3: admissions", schemas/portal.ts). Desktop project only (*.api.spec.ts).
 *
 * - Reads (anonymous / forged cookie → 401) run anywhere.
 * - Everything that POSTs is gated by ALLOW_WRITES=1 (write guard: local DB, in-memory uploads, outbox mail).
 * - Approve/reject tests also need QA_ADMIN_EMAIL / QA_ADMIN_PASSWORD (admin seeded into the LOCAL DB only).
 * Each test registers its own throwaway student(s) (qa+…@example.test, address and qualification carry QA_TAG),
 * so the per-user apply limit (10/hour) and the "one PENDING/APPROVED per course" rule never cross tests.
 *
 * Assumptions to confirm with Backend (from the contract, not the code):
 *  - 422 `fields` keys are the schema field names (courseSlug, qualification, remarks).
 *  - An unknown/malformed admission id is 404 (a malformed one may be 400), never 500.
 *  - GET /admin/admissions validates its query (limit > 100 or an unknown status → 422).
 *  - Approve/reject send the student an email (outbox) mentioning the admission.
 */

const ADMIN_ENDPOINTS = (id: string) => [
  { method: "GET" as const, path: "/admin/admissions" },
  { method: "GET" as const, path: `/admin/admissions/${id}` },
  { method: "POST" as const, path: `/admin/admissions/${id}/approve`, data: { remarks: `${QA_TAG} should be refused` } },
  { method: "POST" as const, path: `/admin/admissions/${id}/reject`, data: { remarks: `${QA_TAG} should be refused` } },
];

/* ============================================================== reads (safe anywhere) */

test.describe("Admissions API: anonymous reads @phase3 @api @security", () => {
  for (const path of ["/me/admissions", "/me/admissions/qa-any-id", "/admin/admissions", "/admin/admissions/qa-any-id"]) {
    test(`GET ${path} without a session → 401 UNAUTHENTICATED`, async ({ playwright }) => {
      const ctx = await playwright.request.newContext();
      await expectError(await ctx.get(api(path)), 401, "UNAUTHENTICATED");
      await ctx.dispose();
    });
  }

  test("forged vc_session → 401 on /me/admissions and /admin/admissions", async ({ playwright }) => {
    const ctx = await playwright.request.newContext();
    const cookie = `${SESSION_COOKIE}=forged-${"d".repeat(40)}`;
    await expectError(await ctx.get(api("/me/admissions"), { headers: { cookie } }), 401, "UNAUTHENTICATED");
    await expectError(await ctx.get(api("/admin/admissions"), { headers: { cookie } }), 401, "UNAUTHENTICATED");
    await ctx.dispose();
  });
});

/* ============================================================== student writes */

test.describe("Admissions API: apply @phase3 @api", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("apply → 201 PENDING with VCS/ADM/<year>/NNNN; list + detail agree; Aadhaar only masked", async ({ apiStudent }) => {
    const { client, student } = apiStudent;
    const slug = pickCourse();
    const course = courseBySlug(slug);
    const q = qualificationText("apply");
    const res = await applyViaApi(client, { courseSlug: slug, qualification: q });
    const text = await res.text();
    expect(res.status(), text).toBe(201);
    expectNoFullAadhaar(text, student.aadhaar, "POST /me/admissions");
    const a = JSON.parse(text) as AdmissionDto;
    expectAdmissionDto(a);
    expect(a.status).toBe("PENDING");
    expect(a.courseSlug).toBe(slug);
    expect(a.courseName).toBe(course.name);
    expect(Number(a.admissionNo.match(ADMISSION_NO_RE)![1])).toBe(kolkataYear(a.createdAt));
    expect(a.id, "ids in URLs must not be sequential integers").not.toMatch(/^\d+$/);
    expect(a.reviewedAt).toBeUndefined();

    const list = await myAdmissionList(client);
    expect(list.map((x) => x.id)).toEqual([a.id]);
    expect(list[0]).toMatchObject({ admissionNo: a.admissionNo, status: "PENDING", courseSlug: slug });

    const detailRes = await myAdmission(client, a.id);
    const detailText = await detailRes.text();
    expect(detailRes.status(), detailText).toBe(200);
    expectNoFullAadhaar(detailText, student.aadhaar, "GET /me/admissions/:id");
    const d = JSON.parse(detailText) as AdmissionDetailDto;
    expect(d).toMatchObject({ id: a.id, admissionNo: a.admissionNo, status: "PENDING", qualification: q });
    expect(d.student).toMatchObject({
      regNo: student.regNo,
      fullName: student.fullName,
      fatherName: student.fatherName,
      dob: student.dob,
      mobile: student.mobile,
      email: student.email.toLowerCase(),
      pincode: student.pincode,
      aadhaarMasked: maskedAadhaar(student.aadhaar),
    });
    expect(d.course).toMatchObject({ slug, name: course.name, nameHi: course.nameHi, durationMonths: course.durationMonths, fee: course.fee });
    expect(d.signatureUrl, "no signature uploaded").toBeUndefined();
    // The detail is for the printable form: no secrets.
    expect(detailText).not.toMatch(/password|aadhaar_?enc|signature_?key|photo_?key/i);
  });

  test("apply with a signature → detail has a signatureUrl; Hindi qualification round-trips", async ({ apiStudent }) => {
    const q = `${QA_TAG} इंटरमीडिएट (12वीं), यूपी बोर्ड`;
    const a = await applyOk(apiStudent.client, { courseSlug: pickCourse(), qualification: q, signature: PNG_SIGNATURE });
    const d = (await (await myAdmission(apiStudent.client, a.id)).json()) as AdmissionDetailDto;
    expect(d.qualification).toBe(q);
    expect(typeof d.signatureUrl).toBe("string");
    expect(d.signatureUrl!.length).toBeGreaterThan(0);
  });

  test("list is newest first; Admission Nos are unique and increasing", async ({ apiStudent }) => {
    const c1 = pickCourse();
    const c2 = pickCourse([c1]);
    const a1 = await applyOk(apiStudent.client, { courseSlug: c1 });
    const a2 = await applyOk(apiStudent.client, { courseSlug: c2 });
    expect(a2.admissionNo).not.toBe(a1.admissionNo);
    const seq = (no: string) => Number(no.match(ADMISSION_NO_RE)![2]);
    if (a1.admissionNo.split("/")[2] === a2.admissionNo.split("/")[2]) expect(seq(a2.admissionNo)).toBeGreaterThan(seq(a1.admissionNo));
    const list = await myAdmissionList(apiStudent.client);
    expect(list.map((x) => x.id)).toEqual([a2.id, a1.id]);
  });

  test("a second application for the same course while PENDING → 409 CONFLICT, nothing created", async ({ apiStudent }) => {
    const slug = pickCourse();
    const a = await applyOk(apiStudent.client, { courseSlug: slug });
    await expectError(await applyViaApi(apiStudent.client, { courseSlug: slug }), 409, "CONFLICT");
    expect((await myAdmissionList(apiStudent.client)).map((x) => x.id)).toEqual([a.id]);
  });

  test("two concurrent applications for the same course → exactly one 201, the other 409", async ({ apiStudent }) => {
    const slug = pickCourse();
    const results = await Promise.all([applyViaApi(apiStudent.client, { courseSlug: slug }), applyViaApi(apiStudent.client, { courseSlug: slug })]);
    const statuses = results.map((r) => r.status()).sort();
    expect(statuses, "DB partial unique index must stop the race").toEqual([201, 409]);
    expect(await myAdmissionList(apiStudent.client)).toHaveLength(1);
  });

  test("unknown course → 404 NOT_FOUND", async ({ apiStudent }) => {
    await expectError(await applyViaApi(apiStudent.client, { courseSlug: UNKNOWN_COURSE }), 404, "NOT_FOUND");
    expect(await myAdmissionList(apiStudent.client)).toEqual([]);
  });

  test("422 VALIDATION_FAILED with field errors; a smuggled status is ignored", async ({ apiStudent }) => {
    const c = apiStudent.client;
    const cases: { name: string; res: () => Promise<APIResponse>; field: string }[] = [
      { name: "no courseSlug", res: () => applyViaApi(c, { omit: ["courseSlug"] }), field: "courseSlug" },
      { name: "blank courseSlug", res: () => applyViaApi(c, { courseSlug: "   " }), field: "courseSlug" },
      { name: "no qualification", res: () => applyViaApi(c, { omit: ["qualification"] }), field: "qualification" },
      { name: "whitespace qualification", res: () => applyViaApi(c, { qualification: "    " }), field: "qualification" },
      { name: "qualification > 500", res: () => applyViaApi(c, { qualification: `${QA_TAG} ${"x".repeat(510)}` }), field: "qualification" },
    ];
    for (const k of cases) {
      const body = await expectError(await k.res(), 422, "VALIDATION_FAILED");
      expect(Object.keys(body.error.fields ?? {}), k.name).toContain(k.field);
    }
    expect(await myAdmissionList(c), "nothing created by invalid requests").toEqual([]);

    // Mass assignment: status / admissionNo in the body must not be taken.
    const a = await applyOk(c, { courseSlug: pickCourse(), extra: { status: "APPROVED", admissionNo: "VCS/ADM/2000/0001", remarks: "self-approved" } });
    expect(a.status).toBe("PENDING");
    expect(a.admissionNo).not.toBe("VCS/ADM/2000/0001");
    expect(a.remarks).toBeUndefined();
  });

  test("signature upload abuse: > 2 MB → 413, non-image bytes with an image name → 415, nothing created", async ({ apiStudent }) => {
    const c = apiStudent.client;
    const slug = pickCourse();
    await expectError(
      await applyViaApi(c, { courseSlug: slug, signature: { name: "signature.png", mimeType: "image/png", buffer: oversizePng() } }),
      413,
      "PAYLOAD_TOO_LARGE",
    );
    for (const [name, buffer] of [
      ["signature.png", FAKE_EXE],
      ["signature.jpg", FAKE_HTML],
    ] as const) {
      await expectError(
        await applyViaApi(c, { courseSlug: slug, signature: { name, mimeType: name.endsWith(".png") ? "image/png" : "image/jpeg", buffer } }),
        415,
        "UNSUPPORTED_MEDIA",
      );
    }
    await expectError(
      await applyViaApi(c, {
        courseSlug: slug,
        signature: { name: "signature.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>') },
      }),
      415,
      "UNSUPPORTED_MEDIA",
    );
    expect(await myAdmissionList(c), "a rejected upload must not leave an admission behind").toEqual([]);
    // The same course still works with a valid signature afterwards.
    await applyOk(c, { courseSlug: slug, signature: { name: "signature.png", mimeType: "image/png", buffer: TINY_PNG } });
  });

  test("missing or wrong CSRF token → 403 CSRF_FAILED, nothing created", async ({ apiStudent }) => {
    const c = apiStudent.client;
    await expectError(await applyViaApi(c, { courseSlug: pickCourse() }, { csrf: false }), 403, "CSRF_FAILED");
    const wrong = await c.write("POST", "/me/admissions", {
      csrf: false,
      headers: { [CSRF_HEADER]: "qa-wrong-token" },
      multipart: { courseSlug: pickCourse(), qualification: qualificationText("csrf") },
    });
    await expectError(wrong, 403, "CSRF_FAILED");
    expect(await myAdmissionList(c)).toEqual([]);
  });

  test("anonymous POST /me/admissions (with a valid CSRF pair) → 401", async ({ playwright }) => {
    const ctx = await playwright.request.newContext();
    const headers = await csrfHeaders(ctx);
    const res = await ctx.post(api("/me/admissions"), {
      headers,
      multipart: { courseSlug: pickCourse(), qualification: qualificationText("anon") },
    });
    await expectError(res, 401, "UNAUTHENTICATED");
    for (const action of ["approve", "reject"]) {
      await expectError(await ctx.post(api(`/admin/admissions/qa-any-id/${action}`), { headers, data: { remarks: `${QA_TAG} anon` } }), 401, "UNAUTHENTICATED");
    }
    await ctx.dispose();
  });

  test("dashboard after applying: totalCourses 1, activeCourses 0, latestAdmission PENDING", async ({ apiStudent }) => {
    const a = await applyOk(apiStudent.client, { courseSlug: pickCourse() });
    const dash = (await (await apiStudent.client.dashboard()).json()) as DashboardDto;
    expect(dash.counts).toMatchObject({ totalCourses: 1, activeCourses: 0, completedCourses: 0 });
    expect(dash.latestAdmission).toMatchObject({ id: a.id, admissionNo: a.admissionNo, status: "PENDING" });
  });
});

/* ============================================================== IDOR + roles */

test.describe("Admissions API: IDOR and role checks @phase3 @api @security", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("student B cannot read student A's admission (404) and never sees it in their list", async ({ apiStudent, playwright, request }) => {
    const a = await applyOk(apiStudent.client, { courseSlug: pickCourse(), signature: PNG_SIGNATURE });
    const b = await newApiStudent(playwright, request, "idor");
    try {
      const res = await myAdmission(b.client, a.id);
      const text = await res.text();
      await expectError(res, 404, "NOT_FOUND");
      expect(text).not.toContain(a.admissionNo);
      expect(text).not.toContain(apiStudent.student.regNo);
      expect((await myAdmissionList(b.client)).map((x) => x.id)).not.toContain(a.id);
      // B's dashboard does not show A's admission either.
      const dash = (await (await b.client.dashboard()).json()) as DashboardDto;
      expect(dash.latestAdmission?.id).not.toBe(a.id);
    } finally {
      await b.ctx.dispose();
    }
    // A still sees it.
    expect((await myAdmission(apiStudent.client, a.id)).status()).toBe(200);
  });

  test("unknown and malformed admission ids → 404 (malformed may be 400), never 500", async ({ apiStudent }) => {
    await expectError(await myAdmission(apiStudent.client, "qa-does-not-exist"), 404, "NOT_FOUND");
    for (const id of ["00000000-0000-0000-0000-000000000000", "1 OR 1=1", "'; DROP TABLE admissions;--", "x".repeat(300)]) {
      const res = await myAdmission(apiStudent.client, id);
      expect([400, 404], `${id.slice(0, 40)} → ${res.status()}`).toContain(res.status());
    }
  });

  test("a student calling every /admin/admissions endpoint → 403 FORBIDDEN; nothing changes", async ({ apiStudent }) => {
    const a = await applyOk(apiStudent.client, { courseSlug: pickCourse() });
    for (const e of ADMIN_ENDPOINTS(a.id)) {
      const res =
        e.method === "GET"
          ? await apiStudent.client.request.get(apiStudent.client.url(e.path))
          : await apiStudent.client.write("POST", e.path, { data: e.data });
      await expectError(res, 403, "FORBIDDEN");
    }
    const after = (await (await myAdmission(apiStudent.client, a.id)).json()) as AdmissionDetailDto;
    expect(after.status).toBe("PENDING");
  });
});

/* ============================================================== admin decisions */

test.describe("Admissions API: admin approve / reject @phase3 @api", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  test("approve → 200 APPROVED with remarks; student sees it; dashboard counts; same course again → 409", async ({ admin, apiStudent, request }) => {
    const slug = pickCourse();
    const a = await applyOk(apiStudent.client, { courseSlug: slug });
    const mailsBefore = await mailCount(request, apiStudent.student.email);
    const remarks = `${QA_TAG} approved, welcome`;
    const ok = await approveOk(admin, a.id, remarks);
    expect(ok).toMatchObject({ id: a.id, admissionNo: a.admissionNo, status: "APPROVED", remarks });
    expect(Number.isNaN(Date.parse(ok.reviewedAt ?? "")), "reviewedAt set").toBe(false);

    const d = (await (await myAdmission(apiStudent.client, a.id)).json()) as AdmissionDetailDto;
    expect(d).toMatchObject({ status: "APPROVED", remarks });
    const dash = (await (await apiStudent.client.dashboard()).json()) as DashboardDto;
    expect(dash.counts).toMatchObject({ totalCourses: 1, activeCourses: 1, completedCourses: 0 });
    expect(dash.latestAdmission).toMatchObject({ id: a.id, admissionNo: a.admissionNo, status: "APPROVED" });

    await expectError(await applyViaApi(apiStudent.client, { courseSlug: slug }), 409, "CONFLICT");

    // The student is told by email (outbox) — failure to mail is not fatal on the server, but locally it must arrive.
    await expect.poll(() => mailCount(request, apiStudent.student.email), { timeout: 10_000 }).toBeGreaterThan(mailsBefore);
  });

  test("approve without remarks is allowed; remarks > 500 → 422", async ({ admin, apiStudent }) => {
    const a = await applyOk(apiStudent.client, { courseSlug: pickCourse() });
    const tooLong = await expectError(await approve(admin, a.id, `${QA_TAG} ${"r".repeat(510)}`), 422, "VALIDATION_FAILED");
    expect(Object.keys(tooLong.error.fields ?? {})).toContain("remarks");
    const ok = await approveOk(admin, a.id);
    expect(ok.status).toBe("APPROVED");
  });

  test("reject needs a reason (422); with one → REJECTED + remarks; the same course can be applied for again", async ({ admin, apiStudent }) => {
    const slug = pickCourse();
    const a = await applyOk(apiStudent.client, { courseSlug: slug });
    for (const remarks of [undefined, "", "  ", "ab"]) {
      const body = await expectError(await reject(admin, a.id, remarks), 422, "VALIDATION_FAILED");
      expect(Object.keys(body.error.fields ?? {}), `remarks=${JSON.stringify(remarks)}`).toContain("remarks");
    }
    const reason = `${QA_TAG} documents missing`;
    const r = await rejectOk(admin, a.id, reason);
    expect(r).toMatchObject({ id: a.id, status: "REJECTED", remarks: reason });

    const d = (await (await myAdmission(apiStudent.client, a.id)).json()) as AdmissionDetailDto;
    expect(d).toMatchObject({ status: "REJECTED", remarks: reason });
    const dash = (await (await apiStudent.client.dashboard()).json()) as DashboardDto;
    expect(dash.counts.totalCourses, "REJECTED does not count").toBe(0);
    expect(dash.counts.activeCourses).toBe(0);

    const again = await applyOk(apiStudent.client, { courseSlug: slug });
    expect(again.id).not.toBe(a.id);
    expect(again.admissionNo).not.toBe(a.admissionNo);
    expect(again.status).toBe("PENDING");
    const list = await myAdmissionList(apiStudent.client);
    expect(list.map((x) => x.id)).toEqual([again.id, a.id]);
  });

  test("only PENDING can be decided: approve/reject an APPROVED or REJECTED admission → 409", async ({ admin, apiStudent }) => {
    const c1 = pickCourse();
    const approved = await applyOk(apiStudent.client, { courseSlug: c1 });
    const rejected = await applyOk(apiStudent.client, { courseSlug: pickCourse([c1]) });
    await approveOk(admin, approved.id, `${QA_TAG} ok`);
    await rejectOk(admin, rejected.id);
    await expectError(await approve(admin, approved.id), 409, "CONFLICT");
    await expectError(await reject(admin, approved.id, `${QA_TAG} too late`), 409, "CONFLICT");
    await expectError(await approve(admin, rejected.id), 409, "CONFLICT");
    await expectError(await reject(admin, rejected.id, `${QA_TAG} twice`), 409, "CONFLICT");
    const list = await myAdmissionList(apiStudent.client);
    expect(list.find((x) => x.id === approved.id)?.status).toBe("APPROVED");
    expect(list.find((x) => x.id === rejected.id)?.status).toBe("REJECTED");
  });

  test("two concurrent approve calls → exactly one 200, the other 409", async ({ admin, apiStudent }) => {
    const a = await applyOk(apiStudent.client, { courseSlug: pickCourse() });
    const res = await Promise.all([approve(admin, a.id, `${QA_TAG} race 1`), approve(admin, a.id, `${QA_TAG} race 2`)]);
    expect(res.map((r) => r.status()).sort()).toEqual([200, 409]);
    const d = (await (await myAdmission(apiStudent.client, a.id)).json()) as AdmissionDetailDto;
    expect(d.status).toBe("APPROVED");
  });

  test("concurrent approve + reject → exactly one wins, final status matches the winner", async ({ admin, apiStudent }) => {
    const a = await applyOk(apiStudent.client, { courseSlug: pickCourse() });
    const [ap, rj] = await Promise.all([approve(admin, a.id), reject(admin, a.id, `${QA_TAG} race reject`)]);
    expect([ap.status(), rj.status()].sort()).toEqual([200, 409]);
    const d = (await (await myAdmission(apiStudent.client, a.id)).json()) as AdmissionDetailDto;
    expect(d.status).toBe(ap.status() === 200 ? "APPROVED" : "REJECTED");
  });

  test("missing CSRF on approve/reject → 403 CSRF_FAILED; unknown id → 404", async ({ admin, apiStudent }) => {
    const a = await applyOk(apiStudent.client, { courseSlug: pickCourse() });
    await expectError(await approve(admin, a.id, undefined, { csrf: false }), 403, "CSRF_FAILED");
    await expectError(await reject(admin, a.id, `${QA_TAG} no csrf`, { csrf: false }), 403, "CSRF_FAILED");
    expect(((await (await myAdmission(apiStudent.client, a.id)).json()) as AdmissionDetailDto).status).toBe("PENDING");
    await expectError(await approve(admin, "qa-does-not-exist"), 404, "NOT_FOUND");
    await expectError(await reject(admin, "qa-does-not-exist", `${QA_TAG} nope`), 404, "NOT_FOUND");
    await expectError(await adminDetail(admin, "qa-does-not-exist"), 404, "NOT_FOUND");
  });

  test("admin list: status filter, search by Admission No / Reg No / email, pagination, newest first", async ({ admin, apiStudent }) => {
    const { student } = apiStudent;
    const c1 = pickCourse();
    const pending = await applyOk(apiStudent.client, { courseSlug: c1 });
    const approved = await applyOk(apiStudent.client, { courseSlug: pickCourse([c1]) });
    await approveOk(admin, approved.id, `${QA_TAG} list`);

    const byNo = await adminRows(admin, { q: pending.admissionNo });
    expect(byNo.items.map((r) => r.id)).toContain(pending.id);
    const row = byNo.items.find((r) => r.id === pending.id)!;
    expect(row).toMatchObject({
      admissionNo: pending.admissionNo,
      status: "PENDING",
      regNo: student.regNo,
      studentName: student.fullName,
      email: student.email.toLowerCase(),
      mobile: student.mobile,
    });
    expectNoFullAadhaar(JSON.stringify(byNo), student.aadhaar, "GET /admin/admissions");

    const byReg = await adminRows(admin, { q: student.regNo.toLowerCase(), limit: 100 });
    expect(byReg.items.map((r) => r.id).sort()).toEqual([pending.id, approved.id].sort());
    expect(byReg.total).toBe(2);
    expect(byReg.items[0].id, "newest first").toBe(approved.id);

    const byEmail = await adminRows(admin, { q: student.email.toUpperCase(), limit: 100 });
    expect(byEmail.items.map((r) => r.id)).toEqual(expect.arrayContaining([pending.id, approved.id]));

    const onlyPending = await adminRows(admin, { q: student.regNo, status: "PENDING" });
    expect(onlyPending.items.map((r) => r.id)).toEqual([pending.id]);
    const onlyApproved = await adminRows(admin, { q: student.regNo, status: "APPROVED" });
    expect(onlyApproved.items.map((r) => r.id)).toEqual([approved.id]);
    const allPending = await adminRows(admin, { status: "PENDING", limit: 50 });
    expect(allPending.items.every((r) => r.status === "PENDING")).toBe(true);
    const times = allPending.items.map((r) => Date.parse(r.createdAt));
    expect(times, "newest first").toEqual([...times].sort((x, y) => y - x));

    const page1 = await adminRows(admin, { q: student.regNo, limit: 1, page: 1 });
    const page2 = await adminRows(admin, { q: student.regNo, limit: 1, page: 2 });
    expect(page1).toMatchObject({ page: 1, limit: 1, total: 2 });
    expect(page1.items).toHaveLength(1);
    expect(page2.items).toHaveLength(1);
    expect(page2.items[0].id).not.toBe(page1.items[0].id);

    expect((await adminRows(admin, { q: `qa-nothing-${Date.now()}` })).total).toBe(0);
    await expectError(await adminList(admin, { limit: 101 }), 422, "VALIDATION_FAILED");
    await expectError(await adminList(admin, { status: "BOGUS" }), 422, "VALIDATION_FAILED");
  });

  test("admin detail: AdmissionDetailDto with the student's data, never the full Aadhaar", async ({ admin, apiStudent }) => {
    const { student } = apiStudent;
    const a = await applyOk(apiStudent.client, { courseSlug: pickCourse(), signature: PNG_SIGNATURE });
    const res = await adminDetail(admin, a.id);
    const text = await res.text();
    expect(res.status(), text).toBe(200);
    expectNoFullAadhaar(text, student.aadhaar, "GET /admin/admissions/:id");
    const d = JSON.parse(text) as AdmissionDetailDto;
    expect(d).toMatchObject({ id: a.id, admissionNo: a.admissionNo, status: "PENDING" });
    expect(d.student).toMatchObject({ regNo: student.regNo, fullName: student.fullName, aadhaarMasked: maskedAadhaar(student.aadhaar) });
    expect(typeof d.signatureUrl).toBe("string");
  });
});
