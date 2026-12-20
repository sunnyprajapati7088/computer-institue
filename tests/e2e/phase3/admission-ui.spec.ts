import { test, type Page, type Request, type Route } from "@playwright/test";
import type { AdmissionDetailDto } from "@vc/shared";
import { WEB_URL } from "../support/env";
import { TINY_PNG, blockApiWrites, oversizePng, recordApiWrites } from "../support/phase1";
import { main, pathOf } from "../support/phase2";
import {
  A4_WIDTH_PX,
  ADMISSION_BUTTON,
  ADMISSION_NO_IN_TEXT,
  COURSE_SLUGS,
  DECLARATION_ERROR,
  MOCK_ADMISSION_ID,
  MOCK_ADMISSION_NO,
  MOCK_REG_NO,
  NOT_FOUND_TEXT,
  NO_ACCESS_TEXT,
  PNG_SIGNATURE,
  SAMPLE_BANK,
  UNKNOWN_COURSE,
  admissionField,
  adminRow,
  courseBySlug,
  declarationBox,
  dialog,
  expect,
  fakeDetail,
  fakeProfile,
  fillAdmissionForm,
  hasA4PageRule,
  mockPortal,
  printButton,
  printPath,
  qualificationText,
  selectedCourse,
  signatureInput,
  siteChrome,
  statusRe,
  submitButton,
  toDto,
  waitForPortal,
  waitHydrated,
  whatsappLinks,
} from "../support/phase3";

/**
 * Phase 3 admission UI, READ-ONLY: every POST to /api/v1 is blocked or mocked (blockApiWrites first, mocks after;
 * later routes win) and the logged-in student/admin is faked with mockPortal() (forged vc_session cookie + GET
 * mocks). Safe against any server. Desktop + mobile.
 *
 * Messages come from the shared Zod schemas (schemas/portal.ts + common.ts textBlock):
 *   "Select a course", "Highest qualification & details is required",
 *   "Highest qualification & details must be at most 500 characters", "Please give a reason".
 *
 * UI ASSUMPTIONS (PM: align with apps/web; see also the header of support/phase3.ts):
 *  - /dashboard/admission/new shows the student's name and Reg No (prefilled, read-only) above the fields.
 *  - Controls: [name=courseSlug] (select or radios), [name=qualification], input[type=file] (name "signature",
 *    accept contains "image"), declaration checkbox (name "declaration" or label matching DECLARATION_NAME).
 *  - With no ?course= the course control starts empty ("Select a course" placeholder).
 *  - The declaration error text matches DECLARATION_ERROR; the signature errors match the Phase 2 photo wording
 *    (/too large|larger than|exceeds|at most 2 MB/ and /jpe?g|png|webp|image/ + /only|must|allowed|not supported|invalid/).
 *  - On 201 the form navigates to /dashboard/admission/<id>/print. Server errors (409 message, 422 fields) are shown on the form.
 *  - Print page: one Print button (name /print|save as pdf/), hidden in print media; site header/footer/WhatsApp hidden in
 *    print media; "Pay the fee at the institute office" when the detail has no `bank`; an unknown id shows NOT_FOUND_TEXT.
 *  - /dashboard/admission lists Admission No + status word + a link to the print page; a link to the apply form.
 *  - /admin/admissions for a STUDENT shows NO_ACCESS_TEXT (and no rows). Logged out → /login?next=/admin/admissions.
 *  - Course detail page: a link named /apply/i with href /dashboard/admission/new?course=<slug>.
 */

const QUAL_REQUIRED = "Highest qualification & details is required";
const QUAL_TOO_LONG = "Highest qualification & details must be at most 500 characters";
const SIZE_ERROR = /too large|larger than|exceeds|at most 2 ?MB/i;

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const isPost = (r: Request, pathEnd: string) => r.method() === "POST" && new URL(r.url()).pathname.endsWith(pathEnd);

async function openForm(page: Page, query = ""): Promise<void> {
  const res = await page.goto(`/dashboard/admission/new${query}`);
  expect(res?.status(), "HTTP status").toBe(200);
  expect(pathOf(page)).toBe("/dashboard/admission/new");
  await waitHydrated(admissionField(page, "qualification"));
  await waitForPortal(page);
}

/* ============================================================== form */

test.describe("Admission form (UI, mocked student, no writes) @phase3", () => {
  test("shows the student's prefilled details and the contract fields", async ({ page }) => {
    await blockApiWrites(page);
    await mockPortal(page);
    await openForm(page);
    const p = fakeProfile();
    await expect(main(page)).toContainText(p.fullName);
    await expect(main(page)).toContainText(MOCK_REG_NO);
    await expect(main(page).locator('[name="courseSlug"]').first()).toBeVisible();
    await expect(admissionField(page, "qualification")).toBeVisible();
    await expect(signatureInput(page)).toHaveAttribute("accept", /image/);
    await expect(declarationBox(page)).toBeVisible();
    await expect(declarationBox(page)).not.toBeChecked();
    await expect(submitButton(page)).toBeVisible();
  });

  test("?course=<slug> preselects that course", async ({ page }) => {
    await blockApiWrites(page);
    await mockPortal(page);
    const slug = COURSE_SLUGS[3];
    await openForm(page, `?course=${slug}`);
    await expect.poll(() => selectedCourse(page)).toBe(slug);
    await expect(main(page)).toContainText(courseBySlug(slug).name);
  });

  test("?course=<unknown> does not crash and selects nothing bogus", async ({ page }) => {
    await blockApiWrites(page);
    await mockPortal(page);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openForm(page, `?course=${UNKNOWN_COURSE}`);
    expect(await selectedCourse(page)).not.toBe(UNKNOWN_COURSE);
    expect(errors).toEqual([]);
  });

  test("empty submit: required messages, aria-invalid, nothing sent", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await mockPortal(page);
    await openForm(page);
    await submitButton(page).click();
    if ((await selectedCourse(page)) === "") await expect(main(page).getByText("Select a course").first()).toBeVisible();
    await expect(main(page).getByText(QUAL_REQUIRED).first()).toBeVisible();
    await expect(admissionField(page, "qualification")).toHaveAttribute("aria-invalid", "true");
    expect(sent).toEqual([]);
  });

  test("the declaration must be ticked", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await mockPortal(page);
    await openForm(page);
    await fillAdmissionForm(page, { courseSlug: COURSE_SLUGS[0], qualification: qualificationText("decl"), declaration: false });
    await submitButton(page).click();
    await expect(main(page).getByText(DECLARATION_ERROR).first()).toBeVisible();
    expect(sent).toEqual([]);
  });

  test("qualification is limited to 500 characters", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await mockPortal(page);
    await openForm(page);
    await fillAdmissionForm(page, { courseSlug: COURSE_SLUGS[0], qualification: "q".repeat(501) });
    const max = await admissionField(page, "qualification").getAttribute("maxlength");
    if (max !== null) {
      expect(Number(max)).toBeLessThanOrEqual(500);
      expect((await admissionField(page, "qualification").inputValue()).length).toBeLessThanOrEqual(500);
    } else {
      await submitButton(page).click();
      await expect(main(page).getByText(QUAL_TOO_LONG).first()).toBeVisible();
      expect(sent).toEqual([]);
    }
  });

  test("signature is optional; > 2 MB and non-images are rejected on the client", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await mockPortal(page);
    await openForm(page);
    await fillAdmissionForm(page, { courseSlug: COURSE_SLUGS[0], qualification: qualificationText("sig") });
    const file = signatureInput(page);

    await file.setInputFiles({ name: "too-big.png", mimeType: "image/png", buffer: oversizePng() });
    await expect(main(page).getByText(SIZE_ERROR).first()).toBeVisible();
    await expect(file).toHaveAttribute("aria-invalid", "true");
    await submitButton(page).click();

    await file.setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%QA\n") });
    await expect(file).toHaveAttribute("aria-invalid", "true");
    await expect(main(page).getByText(/jpe?g|png|webp|image/i).filter({ hasText: /only|must|allowed|not supported|invalid/i }).first()).toBeVisible();
    await submitButton(page).click();
    expect(sent, "no apply request with an invalid signature").toEqual([]);

    await file.setInputFiles({ name: "ok.png", mimeType: "image/png", buffer: TINY_PNG });
    await expect(main(page).getByText(SIZE_ERROR)).toHaveCount(0);
    await expect(file).not.toHaveAttribute("aria-invalid", "true");
  });

  test("valid form → exactly one multipart POST /me/admissions (courseSlug, qualification, signature) → print page", async ({ page }) => {
    await blockApiWrites(page);
    const admissions: AdmissionDetailDto[] = [];
    await mockPortal(page, { admissions });
    const slug = COURSE_SLUGS[2];
    const detail = fakeDetail({}, { courseSlug: slug });
    const bodies: string[] = [];
    await page.route("**/api/v1/me/admissions", async (r) => {
      if (r.request().method() !== "POST") return r.fallback();
      bodies.push((r.request().postDataBuffer() ?? Buffer.alloc(0)).toString("latin1"));
      await new Promise((res) => setTimeout(res, 400)); // keep the request in flight: a second click must not send again
      admissions.unshift(detail);
      return json(r, 201, toDto(detail));
    });
    await openForm(page);
    const q = qualificationText("ui-mock");
    await fillAdmissionForm(page, { courseSlug: slug, qualification: q, signature: PNG_SIGNATURE });
    await submitButton(page).click();
    await submitButton(page).click({ timeout: 1_000 }).catch(() => undefined); // double submit
    await page.waitForURL((u) => u.pathname === printPath(MOCK_ADMISSION_ID), { timeout: 15_000 });
    expect(bodies, "one POST only (double submit guarded)").toHaveLength(1);
    const body = bodies[0];
    expect(body).toMatch(new RegExp(`name="courseSlug"\\r\\n\\r\\n${slug}\\r\\n`));
    expect(body).toContain('name="qualification"');
    expect(body).toContain(q);
    expect(body).toMatch(/name="signature"; filename="[^"]+"/);
    await waitForPortal(page);
    await expect(main(page)).toContainText(MOCK_ADMISSION_NO);
  });

  test("server 409 (already applied) is shown and the student stays on the form", async ({ page }) => {
    await blockApiWrites(page);
    await mockPortal(page);
    const msg = "QA: You already have an admission for this course.";
    await page.route("**/api/v1/me/admissions", (r) =>
      r.request().method() === "POST" ? json(r, 409, { error: { code: "CONFLICT", message: msg } }) : r.fallback(),
    );
    await openForm(page);
    await fillAdmissionForm(page, { courseSlug: COURSE_SLUGS[0], qualification: qualificationText("409") });
    const posted = page.waitForRequest((r) => isPost(r, "/me/admissions"));
    await submitButton(page).click();
    await posted;
    // The form words the conflict itself (with a link to the existing admission when it knows it).
    await expect(main(page).getByText(/already applied|already have/i).filter({ visible: true }).first()).toBeVisible();
    expect(pathOf(page)).toBe("/dashboard/admission/new");
  });

  test("server 422 field errors are shown next to the field", async ({ page }) => {
    await blockApiWrites(page);
    await mockPortal(page);
    const msg = "QA: server rejected this qualification";
    await page.route("**/api/v1/me/admissions", (r) =>
      r.request().method() === "POST"
        ? json(r, 422, { error: { code: "VALIDATION_FAILED", message: "Please check the form", fields: { qualification: msg } } })
        : r.fallback(),
    );
    await openForm(page);
    await fillAdmissionForm(page, { courseSlug: COURSE_SLUGS[0], qualification: qualificationText("422") });
    await submitButton(page).click();
    await expect(main(page).getByText(msg).first()).toBeVisible();
    await expect(admissionField(page, "qualification")).toHaveAttribute("aria-invalid", "true");
  });
});

/* ============================================================== print page */

test.describe("Printable admission form (UI, mocked) @phase3", () => {
  test("shows Admission No, Reg No, course, PENDING and the fee note when no bank details are set", async ({ page }) => {
    await blockApiWrites(page);
    const d = fakeDetail({}, { courseSlug: COURSE_SLUGS[1], bank: null });
    await mockPortal(page, { admissions: [d] });
    const res = await page.goto(printPath(d.id));
    expect(res?.status()).toBe(200);
    await waitForPortal(page);
    const m = main(page);
    await expect(m).toContainText(d.admissionNo);
    await expect(m).toContainText(d.student.regNo);
    await expect(m).toContainText(d.courseName);
    await expect(m).toContainText(d.student.fullName);
    await expect(m).toContainText(d.student.fatherName);
    await expect(m).toContainText(d.qualification);
    await expect(m.getByText(statusRe("PENDING")).first()).toBeVisible();
    await expect(m.getByText(/pay the fee at the institute office/i).first()).toBeVisible();
    await expect(m).not.toContainText(SAMPLE_BANK.accountNo);
  });

  test("bank details are printed when the owner has set them", async ({ page }) => {
    await blockApiWrites(page);
    const d = fakeDetail({}, { bank: SAMPLE_BANK });
    await mockPortal(page, { admissions: [d] });
    await page.goto(printPath(d.id));
    await waitForPortal(page);
    for (const v of [SAMPLE_BANK.accountName, SAMPLE_BANK.bankName, SAMPLE_BANK.accountNo, SAMPLE_BANK.ifsc]) {
      await expect(main(page), v).toContainText(v);
    }
  });

  test("@page A4 rule; print media hides header, footer, WhatsApp and the Print button; the form fits A4 width", async ({ page }) => {
    await blockApiWrites(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __qaPrinted: number; print: () => void };
      w.__qaPrinted = 0;
      w.print = () => {
        w.__qaPrinted += 1;
      };
    });
    const d = fakeDetail({}, { bank: null });
    await mockPortal(page, { admissions: [d] });
    await page.goto(printPath(d.id));
    await waitForPortal(page);
    await expect(main(page)).toContainText(d.admissionNo);

    // Screen: a Print button that opens the browser's print dialog.
    const btn = printButton(page).filter({ visible: true }).first();
    await expect(btn).toBeVisible();
    await btn.click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __qaPrinted: number }).__qaPrinted)).toBe(1);

    expect(await hasA4PageRule(page), "a CSS @page { size: A4 } rule").toBe(true);

    // Print: A4 portrait at 96 dpi.
    await page.setViewportSize({ width: A4_WIDTH_PX, height: 1123 });
    await page.emulateMedia({ media: "print" });
    await expect(siteChrome(page).filter({ visible: true }), "site header/footer hidden in print").toHaveCount(0);
    await expect(whatsappLinks(page).filter({ visible: true }), "WhatsApp hidden in print").toHaveCount(0);
    await expect(printButton(page).filter({ visible: true }), "Print button hidden in print").toHaveCount(0);
    await expect(main(page)).toBeVisible();
    await expect(main(page)).toContainText(d.admissionNo);
    const overflow = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth);
    expect(overflow, "no horizontal overflow at A4 width").toBeLessThanOrEqual(1);
    const box = await main(page).boundingBox();
    expect(box!.width).toBeLessThanOrEqual(A4_WIDTH_PX + 1);
    await page.emulateMedia({ media: "screen" });
  });

  test("an unknown admission id shows a not-found message, no form", async ({ page }) => {
    await blockApiWrites(page);
    await mockPortal(page, { admissions: [fakeDetail()] });
    await page.goto(printPath("qa-unknown-id"));
    await waitForPortal(page);
    await expect(page.getByText(NOT_FOUND_TEXT).first()).toBeVisible();
    await expect(main(page)).not.toContainText(ADMISSION_NO_IN_TEXT);
  });
});

/* ============================================================== My Admission list */

test.describe("My Admission list (UI, mocked) @phase3", () => {
  test("lists each admission with its status, the rejection reason and a link to its print page", async ({ page }) => {
    await blockApiWrites(page);
    const approved = fakeDetail({ id: "qa-mock-a1", admissionNo: MOCK_ADMISSION_NO.replace(/\d{4}$/, "9998"), status: "APPROVED" }, { courseSlug: COURSE_SLUGS[0] });
    const rejected = fakeDetail(
      { id: "qa-mock-a2", admissionNo: MOCK_ADMISSION_NO.replace(/\d{4}$/, "9997"), status: "REJECTED", remarks: "QA reason: documents missing" },
      { courseSlug: COURSE_SLUGS[1] },
    );
    await mockPortal(page, { admissions: [approved, rejected] });
    const res = await page.goto("/dashboard/admission");
    expect(res?.status()).toBe(200);
    await waitForPortal(page);
    const m = main(page);
    for (const a of [approved, rejected]) {
      await expect(m).toContainText(a.admissionNo);
      await expect(m).toContainText(a.courseName);
      await expect(m.locator(`a[href$="${printPath(a.id)}"]`).first()).toBeVisible();
    }
    await expect(m.getByText(statusRe("APPROVED")).first()).toBeVisible();
    await expect(m.getByText(statusRe("REJECTED")).first()).toBeVisible();
    await expect(m).toContainText(rejected.remarks!);
    await expect(m.locator('a[href^="/dashboard/admission/new"]').first()).toBeVisible();
  });

  test("no admissions yet → a link to the admission form", async ({ page }) => {
    await blockApiWrites(page);
    await mockPortal(page);
    await page.goto("/dashboard/admission");
    await waitForPortal(page);
    await expect(main(page).locator('a[href^="/dashboard/admission/new"]').first()).toBeVisible();
    await expect(main(page)).not.toContainText(ADMISSION_NO_IN_TEXT);
  });
});

/* ============================================================== admin list (mocked) */

test.describe("Admin admissions page (UI, mocked admin, no writes) @phase3", () => {
  test("lists rows with Admission No, Reg No, student name and status", async ({ page }) => {
    await blockApiWrites(page);
    const d = fakeDetail();
    await mockPortal(page, { role: "ADMIN", admissions: [d] });
    const res = await page.goto("/admin/admissions");
    expect(res?.status()).toBe(200);
    await waitForPortal(page);
    const row = adminRow(page, d.admissionNo);
    await expect(row).toBeVisible();
    await expect(row).toContainText(d.student.regNo);
    await expect(row).toContainText(d.student.fullName);
    await expect(row.getByText(statusRe("PENDING")).first()).toBeVisible();
  });

  test("reject opens a reason dialog; an empty reason is refused on the client; the reason is sent", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    const d = fakeDetail();
    const admissions = [d];
    await mockPortal(page, { role: "ADMIN", admissions });
    const bodies: unknown[] = [];
    await page.route("**/api/v1/admin/admissions/*/reject", (r) => {
      bodies.push(r.request().postDataJSON());
      const remarks = (r.request().postDataJSON() as { remarks: string }).remarks;
      admissions[0] = { ...d, status: "REJECTED", remarks, reviewedAt: new Date().toISOString() };
      return json(r, 200, toDto(admissions[0]));
    });
    await page.goto("/admin/admissions");
    await waitForPortal(page);
    await expect(adminRow(page, d.admissionNo)).toBeVisible();
    await adminRow(page, d.admissionNo).getByRole("button", { name: ADMISSION_BUTTON.reject }).first().click();
    const dlg = dialog(page);
    await expect(dlg).toBeVisible();
    const confirm = dlg.getByRole("button", { name: /^(reject|confirm|submit|yes)/i }).first();
    await confirm.click();
    await expect(dlg.getByText("Please give a reason").first()).toBeVisible();
    expect(sent, "no reject without a reason").toEqual([]);
    const reason = "QA reason: incomplete documents";
    await dlg.locator('[name="remarks"]').fill(reason);
    await confirm.click();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toEqual({ remarks: reason });
    await expect(adminRow(page, d.admissionNo).getByText(statusRe("REJECTED")).first()).toBeVisible();
  });

  test("approve sends POST …/approve and the row shows APPROVED", async ({ page }) => {
    await blockApiWrites(page);
    const d = fakeDetail();
    const admissions = [d];
    await mockPortal(page, { role: "ADMIN", admissions });
    const calls: string[] = [];
    await page.route("**/api/v1/admin/admissions/*/approve", (r) => {
      calls.push(new URL(r.request().url()).pathname);
      admissions[0] = { ...d, status: "APPROVED", reviewedAt: new Date().toISOString() };
      return json(r, 200, toDto(admissions[0]));
    });
    await page.goto("/admin/admissions");
    await waitForPortal(page);
    await adminRow(page, d.admissionNo).getByRole("button", { name: ADMISSION_BUTTON.approve }).first().click();
    const dlg = dialog(page);
    if (await dlg.isVisible({ timeout: 1_500 }).catch(() => false)) {
      await dlg.getByRole("button", { name: /^(approve|confirm|yes)/i }).first().click();
    }
    await expect.poll(() => calls).toEqual([`/api/v1/admin/admissions/${MOCK_ADMISSION_ID}/approve`]);
    await expect(adminRow(page, d.admissionNo).getByText(statusRe("APPROVED")).first()).toBeVisible();
  });
});

/* ============================================================== route protection + entry points */

test.describe("Admission routes: protection and entry points (no writes) @phase3 @security", () => {
  for (const path of ["/dashboard/admission", "/dashboard/admission/new?course=c-c", `/dashboard/admission/qa-any/print`, "/admin/admissions"]) {
    test(`${path} while logged out → /login?next=…`, async ({ page }) => {
      await page.goto(path);
      await page.waitForURL((u) => u.pathname === "/login", { timeout: 15_000 });
      expect(new URL(page.url()).searchParams.get("next")).toBe(path);
    });
  }

  test("a student opening /admin/admissions sees a no-access message and no admin data", async ({ page }) => {
    await blockApiWrites(page);
    const d = fakeDetail();
    await mockPortal(page, { role: "STUDENT", admissions: [d] });
    await page.goto("/admin/admissions");
    await waitForPortal(page);
    await expect(page.getByText(NO_ACCESS_TEXT).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: ADMISSION_BUTTON.approve })).toHaveCount(0);
    await expect(page.getByRole("button", { name: ADMISSION_BUTTON.reject })).toHaveCount(0);
  });

  test("course detail 'Apply' links to the admission form with that course; logged out it goes via /login", async ({ page }) => {
    const slug = COURSE_SLUGS[COURSE_SLUGS.length - 1];
    await page.goto(`/courses/${slug}`);
    const apply = main(page).getByRole("link", { name: ADMISSION_BUTTON.apply }).first();
    await expect(apply).toBeVisible();
    const href = (await apply.getAttribute("href")) ?? "";
    const target = new URL(href, WEB_URL);
    expect(target.pathname).toBe("/dashboard/admission/new");
    expect(target.searchParams.get("course")).toBe(slug);
    await apply.click();
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 15_000 });
    expect(new URL(page.url()).searchParams.get("next")).toBe(`/dashboard/admission/new?course=${slug}`);
  });

  test("course detail 'Apply' while logged in opens the form with that course selected", async ({ page }) => {
    await blockApiWrites(page);
    await mockPortal(page);
    const slug = COURSE_SLUGS[5];
    await page.goto(`/courses/${slug}`);
    await main(page).getByRole("link", { name: ADMISSION_BUTTON.apply }).first().click();
    await page.waitForURL((u) => u.pathname === "/dashboard/admission/new", { timeout: 15_000 });
    await waitHydrated(admissionField(page, "qualification"));
    await expect.poll(() => selectedCourse(page)).toBe(slug);
  });
});
