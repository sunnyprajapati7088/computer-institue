import type { AdmissionDetailDto, AttemptDto, CertificateDto } from "@vc/shared";
import { ADMIN_SKIP_REASON, ALLOW_WRITES, HAS_ADMIN, SKIP_RATE_LIMIT, WRITES_SKIP_REASON, api } from "../support/env";
import { csrfHeaders } from "../support/phase1";
import { adminDetail, expectError, myAdmission } from "../support/phase3";
import { answersWithCorrect, approveForExam, approvedStudent, examCourse, expectFinishedAttempt, resetAttempt, startOk, submit } from "../support/phase4";
import {
  CERT_SKIP_REASON,
  DELAY_DAYS,
  EMAIL_LIMIT_PER_HOUR,
  QA_DB_ENABLED,
  QA_RATE_LIMIT_MULTIPLIER,
  VALID_KEYS,
  certificateFor,
  certificateOk,
  dashboardCertificates,
  emailCertificate,
  expect,
  expectCertificateDto,
  expectDelayRule,
  expectDetailMatches,
  expectMatchesResult,
  failedStudent,
  getCertificate,
  getCertificatePdf,
  istDate,
  listCertificates,
  myCertificates,
  outboxWithAttachments,
  passExam,
  passedStudent,
  restoreCertificate,
  restoreOk,
  revokeCertificate,
  revokeOk,
  test,
  verify,
  verifyRaw,
} from "../support/phase5";

/**
 * Phase 5 certificates API: contract + security (packages/shared api.ts "Phase 5: certificates",
 * revokeCertificateSchema, EXAM_RULES.certificateDelayDays). Desktop only (API specs).
 *
 * - Anonymous (→ 401) runs anywhere: writes carry a valid CSRF pair and create nothing.
 * - Everything else: ALLOW_WRITES=1 (write guard: local DB, in-memory uploads, outbox mail) + QA admin; a pass needs
 *   the LOCAL DB answer key and releasing a certificate early needs the LOCAL DB release helper (both QA_DB_URL,
 *   support/qa-db.ts + support/phase5.ts releaseCertificate()).
 * - The "Email me" limit test runs unless SKIP_RATE_LIMIT=1 (uses QA_RATE_LIMIT_MULTIPLIER, default 1).
 *
 * PRECONDITION: the exam course (QA_EXAM_COURSE or a random seeded course) has active questions in the LOCAL DB.
 *
 * Assumptions to confirm with Backend (from the contract, not the code):
 *  - GET /dev/outbox items gain `attachments: [{ filename, contentType }]` (tolerant: name/mimeType/type accepted).
 *  - Admin revoke/restore of an unknown id → 404; a malformed id → 400/404/422, never 500.
 *  - Revoke with a missing/short reason → 422 VALIDATION_FAILED (revokeCertificateSchema), nothing changes.
 *  - Restore clears revokedAt/revokeReason (absent or null).
 *  - The PENDING 403 message contains "available on <date>" (any date format).
 */

const UNKNOWN_ID = "0190a0a0-0000-7000-8000-00000000c0de";
const REASON = "QA automated test: issued in error";

/* ============================================================== anonymous (safe anywhere) */

test.describe("Certificates API: anonymous @phase5 @api @security", () => {
  for (const path of ["/me/certificates", `/me/certificates/${UNKNOWN_ID}`, `/me/certificates/${UNKNOWN_ID}/pdf`]) {
    test(`GET ${path} without a session → 401`, async ({ playwright }) => {
      const ctx = await playwright.request.newContext();
      await expectError(await ctx.get(api(path)), 401, "UNAUTHENTICATED");
      await ctx.dispose();
    });
  }

  test("POST email / admin revoke / admin restore without a session (valid CSRF pair) → 401", async ({ playwright }) => {
    const ctx = await playwright.request.newContext();
    const headers = await csrfHeaders(ctx);
    for (const [path, data] of [
      [`/me/certificates/${UNKNOWN_ID}/email`, {}],
      [`/admin/certificates/${UNKNOWN_ID}/revoke`, { reason: REASON }],
      [`/admin/certificates/${UNKNOWN_ID}/restore`, {}],
    ] as const) {
      await expectError(await ctx.fetch(api(path), { method: "POST", headers, data }), 401, "UNAUTHENTICATED");
    }
    await ctx.dispose();
  });

  test("public verify of an unknown (well-formed) id → 200 NOT_FOUND; malformed → 422", async ({ request }) => {
    expect(await verify(request, "VCS-2000-ZZZZZZ")).toEqual({ status: "NOT_FOUND" });
    const bad = await verifyRaw(request, "not-a-cert");
    expect([400, 422], await bad.text()).toContain(bad.status());
  });
});

/* ============================================================== no pass needed */

test.describe("Certificates API: no certificate without a pass @phase5 @api", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);

  test("a student without results has [] and dashboard certificates 0", async ({ apiStudent }) => {
    expect(await myCertificates(apiStudent.client)).toEqual([]);
    expect(await dashboardCertificates(apiStudent.client)).toBe(0);
  });

  test("a failing student gets no certificate (list, admission detail, dashboard)", async ({ playwright, request, admin }) => {
    const s = await failedStudent(playwright, request, admin);
    try {
      expect(await myCertificates(s.client)).toEqual([]);
      const ad = (await (await myAdmission(s.client, s.admission.id)).json()) as AdmissionDetailDto;
      expect(ad.certificate ?? null).toBeNull();
      const adm = (await (await adminDetail(admin, s.admission.id)).json()) as AdmissionDetailDto;
      expect(adm.certificate ?? null).toBeNull();
      expect(await dashboardCertificates(s.client)).toBe(0);
    } finally {
      await s.ctx.dispose();
    }
  });

  test("unknown / malformed certificate ids → 404 (or 400), never 500", async ({ apiStudent, admin }) => {
    for (const id of [UNKNOWN_ID, "not-a-uuid'--", "1"]) {
      for (const res of [await getCertificate(apiStudent.client, id), await getCertificatePdf(apiStudent.client, id), await emailCertificate(apiStudent.client, id)]) {
        expect([400, 404], `${id}: ${await res.text()}`).toContain(res.status());
      }
    }
    await expectError(await revokeCertificate(admin, UNKNOWN_ID, REASON), 404, "NOT_FOUND");
    await expectError(await restoreCertificate(admin, UNKNOWN_ID), 404, "NOT_FOUND");
    const r3 = await revokeCertificate(admin, "not-a-uuid'--", REASON);
    expect([400, 404, 422], await r3.text()).toContain(r3.status());
  });
});

/* ============================================================== issue + pending */

test.describe("Certificates API: issue on pass, PENDING for 7 days @phase5 @api", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);
  test.skip(!QA_DB_ENABLED, CERT_SKIP_REASON);

  test(`a pass creates exactly one PENDING certificate; availableAt = resultAt + ${DELAY_DAYS} days`, async ({ passed, admin }) => {
    const { client, certificate: c, result, admission } = passed;
    expectCertificateDto(c);
    expect(c.status).toBe("PENDING");
    expect(c.available).toBe(false);
    expectDelayRule(c);
    expectMatchesResult(c, result);
    expect(Date.parse(c.availableAt), "still in the future").toBeGreaterThan(Date.now());
    expect(await myCertificates(client)).toHaveLength(1);
    // AdmissionDetailDto.certificate (student and admin views).
    const ad = (await (await myAdmission(client, admission.id)).json()) as AdmissionDetailDto;
    expect(ad.certificate).toMatchObject({ id: c.id, certNo: c.certNo, status: "PENDING" });
    const adm = (await (await adminDetail(admin, admission.id)).json()) as AdmissionDetailDto;
    expect(adm.certificate).toMatchObject({ id: c.id, certNo: c.certNo, status: "PENDING" });
    // Re-submitting the finished attempt never creates a second one.
    expect((await submit(client, passed.attempt.id)).status()).toBe(200);
    expect(await myCertificates(client)).toHaveLength(1);
    expect(await dashboardCertificates(client), "counts.certificates counts AVAILABLE only").toBe(0);
  });

  test("concurrent submits of a passing attempt create exactly one certificate", async ({ playwright, request, admin }) => {
    const s = await approvedStudent(playwright, request, admin, { tag: "cert-conc" });
    try {
      const a = await startOk(s.client, s.exam.examId);
      const answers = await answersWithCorrect(a, a.questions.length);
      const responses = await Promise.all(Array.from({ length: 6 }, () => submit(s.client, a.id, { answers })));
      for (const r of responses) expect(r.status(), await r.text()).toBe(200);
      const result = expectFinishedAttempt((await responses[0].json()) as AttemptDto);
      expect(result.passed).toBe(true);
      const list = await myCertificates(s.client);
      expect(list, "one certificate per attempt (unique attempt_id)").toHaveLength(1);
      expectMatchesResult(list[0], result);
    } finally {
      await s.ctx.dispose();
    }
  });

  test("PENDING: detail / pdf / email → 403 with the date; verify → NOT_FOUND; no email sent", async ({ passed, request }) => {
    const { client, certificate: c, student } = passed;
    const mailsBefore = (await outboxWithAttachments(request, student.email)).length;
    for (const res of [await getCertificate(client, c.id), await getCertificatePdf(client, c.id), await emailCertificate(client, c.id)]) {
      const err = await expectError(res, 403, "FORBIDDEN");
      expect(err.error.message, "PENDING message names the release date").toMatch(/available on/i);
    }
    expect(await verify(request, c.certNo)).toEqual({ status: "NOT_FOUND" });
    expect((await outboxWithAttachments(request, student.email)).length, "no certificate email while PENDING").toBe(mailsBefore);
    // The message's date is the availableAt date in some format; at least the year is there.
    const err = await expectError(await getCertificate(client, c.id), 403, "FORBIDDEN");
    expect(err.error.message).toContain(istDate(c.availableAt).slice(0, 4));
  });

  test("admin reset of an attempt that has a certificate → 409; certificate and result unchanged", async ({ passed, admin }) => {
    const res = await resetAttempt(admin, passed.attempt.id);
    await expectError(res, 409, "CONFLICT");
    const after = await certificateFor(passed.client, passed.exam.courseSlug);
    expect(after).toMatchObject({ id: passed.certificate.id, certNo: passed.certificate.certNo, status: "PENDING" });
  });
});

/* ============================================================== released (LOCAL DB release helper) */

test.describe("Certificates API: released certificate @phase5 @api", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);
  test.skip(!QA_DB_ENABLED, CERT_SKIP_REASON);

  test("detail matches the student, course and attempt; verifyUrl; dashboard certificates 1", async ({ released }) => {
    const { client, certificate: c, student, result } = released;
    expectCertificateDto(c);
    expect(c.status).toBe("AVAILABLE");
    expect(c.available).toBe(true);
    const d = await certificateOk(client, c.id);
    expectDetailMatches(d, student, result);
    expect(d).toMatchObject({ id: c.id, certNo: c.certNo });
    expect(await dashboardCertificates(client)).toBe(1);
  });

  test("PDF: 200 application/pdf, attachment <certNo>.pdf, no-store, %PDF body", async ({ released }) => {
    const { client, certificate: c } = released;
    const res = await getCertificatePdf(client, c.id);
    expect(res.status()).toBe(200);
    const h = res.headers();
    expect(h["content-type"] ?? "").toMatch(/^application\/pdf\b/);
    const cd = h["content-disposition"] ?? "";
    expect(cd).toMatch(/^attachment\b/i);
    expect(cd).toMatch(new RegExp(`filename\\*?=(UTF-8'')?"?${c.certNo}\\.pdf"?`, "i"));
    expect(h["cache-control"] ?? "").toMatch(/no-store/);
    const body = await res.body();
    expect(body.subarray(0, 4).toString("latin1")).toBe("%PDF");
    expect(body.length, "a real certificate, not an empty file").toBeGreaterThan(1_000);
  });

  test("Email me: 200 and the outbox holds the PDF attachment <certNo>.pdf", async ({ released, request }) => {
    const { client, certificate: c, student } = released;
    const before = (await outboxWithAttachments(request, student.email)).length;
    const res = await emailCertificate(client, c.id);
    expect(res.status(), await res.text()).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    let mails = await outboxWithAttachments(request, student.email);
    await expect.poll(async () => (mails = await outboxWithAttachments(request, student.email)).length, { timeout: 15_000 }).toBeGreaterThan(before);
    const mail = mails.find((m) => m.attachments.some((a) => a.filename === `${c.certNo}.pdf`));
    expect(mail, `an email with ${c.certNo}.pdf attached: ${JSON.stringify(mails.slice(0, 2)).slice(0, 400)}`).toBeTruthy();
    expect(mail!.to.toLowerCase(), "sent to the student's own account email").toBe(student.email.toLowerCase());
    expect(mail!.attachments.find((a) => a.filename === `${c.certNo}.pdf`)!.contentType).toMatch(/^application\/pdf\b/);
  });

  test("public verify VALID returns only certNo, studentName, courseName, grade, issuedOn", async ({ released, request }) => {
    const { certificate: c, student, result } = released;
    const res = await verifyRaw(request, c.certNo);
    expect(res.status()).toBe(200);
    const text = await res.text();
    const v = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(v).sort(), "no other fields").toEqual(VALID_KEYS);
    const d = await certificateOk(released.client, c.id);
    expect(v).toEqual({ status: "VALID", certNo: c.certNo, studentName: student.fullName, courseName: result.courseName, grade: result.grade, issuedOn: d.issuedOn });
    // No other personal data anywhere in the body.
    for (const secret of [student.regNo, student.email, student.mobile, student.aadhaar, student.dob, c.id]) {
      expect(text, "verify leaks personal data").not.toContain(secret);
    }
    // Lower-case input is normalised.
    expect(await verify(request, c.certNo.toLowerCase())).toMatchObject({ status: "VALID", certNo: c.certNo });
  });

  test("revoke → REVOKED everywhere (verify, detail/pdf/email 403, list with reason, dashboard 0); twice → 409; restore → VALID; restore again → 409", async ({
    released,
    admin,
    request,
  }) => {
    const { client, certificate: c, admission } = released;
    expect(await dashboardCertificates(client)).toBe(1);

    const revoked = await revokeOk(admin, c.id, REASON);
    expectCertificateDto(revoked);
    expect(revoked).toMatchObject({ id: c.id, certNo: c.certNo, status: "REVOKED", available: false, revokeReason: REASON });

    expect(await verify(request, c.certNo)).toEqual({ status: "REVOKED", certNo: c.certNo });
    for (const res of [await getCertificate(client, c.id), await getCertificatePdf(client, c.id), await emailCertificate(client, c.id)]) {
      await expectError(res, 403, "FORBIDDEN");
    }
    const [listed] = await myCertificates(client);
    expectCertificateDto(listed);
    expect(listed).toMatchObject({ id: c.id, status: "REVOKED", revokeReason: REASON });
    const adm = (await (await adminDetail(admin, admission.id)).json()) as AdmissionDetailDto;
    expect(adm.certificate).toMatchObject({ id: c.id, status: "REVOKED", revokeReason: REASON });
    expect(await dashboardCertificates(client)).toBe(0);

    await expectError(await revokeCertificate(admin, c.id, REASON), 409, "CONFLICT");

    const restored = await restoreOk(admin, c.id);
    expectCertificateDto(restored);
    expect(restored).toMatchObject({ id: c.id, certNo: c.certNo, status: "AVAILABLE", available: true });
    expect(restored.revokedAt ?? null).toBeNull();
    expect(restored.revokeReason ?? null).toBeNull();
    expect(await verify(request, c.certNo)).toMatchObject({ status: "VALID", certNo: c.certNo });
    expect((await getCertificate(client, c.id)).status()).toBe(200);
    expect(await dashboardCertificates(client)).toBe(1);

    await expectError(await restoreCertificate(admin, c.id), 409, "CONFLICT");
  });

  test("revoke validation: missing / short reason → 422 and nothing changes; missing CSRF → 403", async ({ released, admin, request }) => {
    const { certificate: c } = released;
    for (const reason of [undefined, "", "  ", "ab", "x".repeat(301)]) {
      await expectError(await revokeCertificate(admin, c.id, reason), 422, "VALIDATION_FAILED");
    }
    await expectError(await revokeCertificate(admin, c.id, REASON, { csrf: false }), 403);
    expect(await verify(request, c.certNo), "still VALID").toMatchObject({ status: "VALID" });
    // Restore without CSRF on a revoked certificate → 403, still revoked.
    await revokeOk(admin, c.id, REASON);
    await expectError(await restoreCertificate(admin, c.id, { csrf: false }), 403);
    expect(await verify(request, c.certNo)).toEqual({ status: "REVOKED", certNo: c.certNo });
    await restoreOk(admin, c.id);
  });

  test("IDOR: another student gets 404 for A's certificate on detail / pdf / email; never in B's list", async ({ released, apiStudent, request }) => {
    const { certificate: c, student } = released;
    const b = apiStudent.client;
    const mailsA = (await outboxWithAttachments(request, student.email)).length;
    for (const res of [await getCertificate(b, c.id), await getCertificatePdf(b, c.id), await emailCertificate(b, c.id)]) {
      const text = await res.text();
      expect(res.status(), text).toBe(404);
      expect(text).not.toContain(c.certNo);
      expect(text).not.toContain(student.fullName);
    }
    expect(await myCertificates(b)).toEqual([]);
    expect((await outboxWithAttachments(request, student.email)).length, "nothing sent to A").toBe(mailsA);
    expect((await outboxWithAttachments(request, apiStudent.student.email)).filter((m) => m.attachments.length), "nothing sent to B").toEqual([]);
  });

  test("students → 403 on admin revoke / restore; certificate unchanged", async ({ released, request }) => {
    const { client, certificate: c } = released;
    await expectError(await revokeCertificate(client, c.id, REASON), 403, "FORBIDDEN");
    await expectError(await restoreCertificate(client, c.id), 403, "FORBIDDEN");
    expect(await verify(request, c.certNo)).toMatchObject({ status: "VALID" });
  });

  test("Email me without CSRF → 403, nothing sent", async ({ released, request }) => {
    const { client, certificate: c, student } = released;
    const before = (await outboxWithAttachments(request, student.email)).length;
    await expectError(await emailCertificate(client, c.id, { csrf: false }), 403);
    expect((await outboxWithAttachments(request, student.email)).length).toBe(before);
  });

  test("Email me is limited (3 per hour per student) → 429", async ({ released }) => {
    test.skip(SKIP_RATE_LIMIT, "SKIP_RATE_LIMIT=1");
    const limit = EMAIL_LIMIT_PER_HOUR * QA_RATE_LIMIT_MULTIPLIER;
    test.skip(limit > 30, `limit is ${limit} with QA_RATE_LIMIT_MULTIPLIER=${QA_RATE_LIMIT_MULTIPLIER}: run with a test API at RATE_LIMIT_MULTIPLIER<=10`);
    test.setTimeout(30_000 + limit * 3_000);
    const { client, certificate: c } = released;
    for (let i = 0; i < limit; i++) {
      const res = await emailCertificate(client, c.id);
      expect(res.status(), `email #${i + 1}: ${await res.text()}`).toBe(200);
    }
    await expectError(await emailCertificate(client, c.id), 429, "RATE_LIMITED");
  });
});

/* ============================================================== list ordering + types */

test.describe("Certificates API: list @phase5 @api", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);
  test.skip(!HAS_ADMIN, ADMIN_SKIP_REASON);
  test.skip(!QA_DB_ENABLED, CERT_SKIP_REASON);

  test("GET /me/certificates holds PENDING and AVAILABLE certificates, newest first", async ({ playwright, request, admin }) => {
    const a = await passedStudent(playwright, request, admin, { tag: "cert-list" });
    try {
      // Second course for the same student.
      let second: Awaited<ReturnType<typeof approveForExam>>;
      try {
        second = await approveForExam(a.client, admin, examCourse([a.exam.courseSlug]));
      } catch (e) {
        test.skip(true, `needs two courses with questions (QA_EXAM_COURSE): ${(e as Error).message.slice(0, 120)}`);
        return;
      }
      await passExam(a.client, second.exam.examId);
      const list = await myCertificates(a.client);
      expect(list).toHaveLength(2);
      list.forEach((x: CertificateDto) => expectCertificateDto(x));
      expect(Date.parse(list[0].resultAt), "newest first").toBeGreaterThanOrEqual(Date.parse(list[1].resultAt));
      expect(list[0].courseSlug).toBe(second.exam.courseSlug);
      expect(new Set(list.map((x) => x.certNo)).size, "unique cert numbers").toBe(2);
    } finally {
      await a.ctx.dispose();
    }
  });
});
