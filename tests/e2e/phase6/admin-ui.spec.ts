import type { Locator, Page } from "@playwright/test";
import {
  bankDetailsSchema,
  contactSettingsSchema,
  courseSchema,
  createStaffSchema,
  questionSchema,
  sendNotificationSchema,
  type Role,
} from "@vc/shared";
import { WEB_URL } from "../support/env";
import { blockApiWrites, horizontalOverflow } from "../support/phase1";
import { main } from "../support/phase2";
import { mockPortal, waitForPortal, waitHydrated } from "../support/phase3";
import {
  ADMIN_ONLY_PAGES,
  ALL_CONFIRM_TEXT,
  FORM_TEXT,
  IMPORTED_TEXT,
  MOCK_EXAM_ID,
  MOCK_ME_ID,
  MOCK_STUDENT_ID,
  NOTIFICATIONS_PAGE,
  PAGE_READY,
  SENT_TEXT,
  STAFF_PAGES,
  STAMP_ORDER_FLOW,
  STAT_LINKS,
  TID,
  adminMenu,
  cancelIn,
  chooseStatus,
  confirmIn,
  csvFile,
  dialogBox,
  expect,
  field,
  getsSeen,
  isLocked,
  menuLink,
  mockAdmin,
  mockStudents,
  notificationItems,
  optionInputs,
  orderActions,
  paginationControl,
  qRow,
  questionCsv,
  questionsPath,
  rowButton,
  rowWith,
  rows,
  searchInput,
  setField,
  statCard,
  studentPath,
  submitIn,
  test,
  writesSeen,
  type AdminMock,
  type AdminMockOptions,
} from "../support/phase6";

/**
 * Phase 6 admin UI, READ-ONLY: every write to /api/v1 is blocked or mocked (blockApiWrites first, then mockPortal for
 * the session, then mockAdmin: later routes win); the logged-in ADMIN / STAFF / student is faked. Safe against any
 * server. Desktop + mobile. UI assumptions and every locator: header of support/phase6.ts.
 */

async function setup(page: Page, role: Role = "ADMIN", opts: AdminMockOptions = {}): Promise<AdminMock> {
  await blockApiWrites(page);
  await mockPortal(page, { role });
  return mockAdmin(page, { role, ...opts });
}

async function open(page: Page, path: string, ready?: string | null): Promise<void> {
  const res = await page.goto(path);
  expect(res?.status(), `HTTP status of ${path}`).toBe(200);
  await waitForPortal(page);
  if (ready) await expect(main(page).getByTestId(ready).first()).toBeVisible({ timeout: 15_000 });
}

/** Click and accept an optional confirm dialog. */
async function clickMaybeConfirm(page: Page, ctl: Locator): Promise<void> {
  await waitHydrated(ctl);
  await ctl.click();
  const d = dialogBox(page);
  if (await d.isVisible({ timeout: 1_500 }).catch(() => false)) await confirmIn(d).click();
}

const searchParams = (page: Page) => new URL(page.url()).searchParams;

/* ============================================================== menu and roles */

test.describe("Admin menu and roles (mocked) @phase6", () => {
  for (const role of ["ADMIN", "STAFF"] as const) {
    test(`${role}: menu shows every day-to-day page${role === "ADMIN" ? " and every ADMIN-only page" : ", hides ADMIN-only pages"}`, async ({ page }) => {
      await setup(page, role);
      await open(page, "/admin", TID.stats);
      await expect(adminMenu(page)).toBeAttached();
      for (const p of STAFF_PAGES.filter((x) => x !== "/admin")) expect(await menuLink(page, p).count(), `menu link ${p}`).toBeGreaterThan(0);
      for (const p of ADMIN_ONLY_PAGES) {
        const n = await menuLink(page, p).count();
        if (role === "ADMIN") expect(n, `menu link ${p}`).toBeGreaterThan(0);
        else expect(n, `STAFF must not see ${p}`).toBe(0);
      }
    });
  }

  test("STAFF opening any ADMIN-only page sees admin-only-panel and none of the page's controls", async ({ page }) => {
    test.setTimeout(90_000);
    await setup(page, "STAFF");
    for (const p of PAGE_READY.filter((x) => x.adminOnly)) {
      await open(page, p.path);
      await expect(main(page).getByTestId(TID.adminOnly), p.path).toBeVisible({ timeout: 15_000 });
      if (p.ready) await expect(main(page).getByTestId(p.ready), p.path).toHaveCount(0);
    }
  });

  test("STAFF: no CSV download on students / results (exports are ADMIN-only); ADMIN has it", async ({ page }) => {
    await setup(page, "STAFF");
    await open(page, "/admin/students", TID.studentRow);
    await expect(main(page).getByTestId(TID.csvDownload)).toHaveCount(0);
    await open(page, "/admin/results", TID.resultRow);
    await expect(main(page).getByTestId(TID.csvDownload)).toHaveCount(0);
  });

  test("ADMIN: CSV download on students points at the export (or downloads it)", async ({ page }) => {
    await setup(page, "ADMIN");
    await open(page, "/admin/students", TID.studentRow);
    const dl = main(page).getByTestId(TID.csvDownload).first();
    await expect(dl).toBeVisible();
    const href = await dl.getAttribute("href");
    if (href) expect(href).toMatch(/\/admin\/students\/export\.csv/);
    else {
      await waitHydrated(dl);
      const [download] = await Promise.all([page.waitForEvent("download", { timeout: 10_000 }), dl.click()]);
      expect(download.suggestedFilename()).toMatch(/\.csv$/i);
    }
  });
});

/* ============================================================== dashboard */

test.describe("Admin dashboard (mocked) @phase6", () => {
  test("stat cards show the numbers and link to the filtered lists", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin", TID.stats);
    for (const s of STAT_LINKS) {
      const card = statCard(page, s.key);
      await expect(card, s.key).toBeVisible();
      await expect(card).toContainText(String(s.value(mock.stats)));
      const link = card.locator("xpath=ancestor-or-self::a | .//a").first();
      const href = await link.getAttribute("href");
      expect(href, `${s.key} has a link`).toBeTruthy();
      const u = new URL(href!, WEB_URL);
      expect(u.pathname, s.key).toBe(s.path);
      for (const [k, v] of Object.entries(s.query)) expect(u.searchParams.get(k), `${s.key} ?${k}`).toBe(v);
    }
    const first = statCard(page, STAT_LINKS[1].key).locator("xpath=ancestor-or-self::a | .//a").first();
    await waitHydrated(first);
    const req = page.waitForRequest((r) => r.url().includes("/api/v1/admin/enquiries") && new URL(r.url()).searchParams.get("status") === "NEW");
    await first.click();
    await page.waitForURL((u) => u.pathname === "/admin/enquiries" && u.searchParams.get("status") === "NEW", { timeout: 15_000 });
    await req;
  });
});

/* ============================================================== lists */

test.describe("Admin lists: paging and filters live in the URL (mocked) @phase6", () => {
  test("students: next page → ?page=2 and GET page=2; reload keeps it; search → ?q=", async ({ page }) => {
    const mock = await setup(page, "ADMIN", { students: mockStudents(45) });
    await open(page, "/admin/students", TID.studentRow);
    await expect(rows(page, TID.studentRow)).toHaveCount(20);
    const next = paginationControl(page, /next/i);
    await waitHydrated(next);
    await next.click();
    await expect.poll(() => searchParams(page).get("page")).toBe("2");
    await expect.poll(() => getsSeen(mock, /^\/admin\/students$/).some((r) => r.query.page === "2")).toBe(true);
    await expect(rows(page, TID.studentRow)).toHaveCount(20);
    await expect(rowWith(page, TID.studentRow, "Qamock Student 021")).toBeVisible();
    mock.seen.length = 0;
    await page.reload();
    await waitForPortal(page);
    await expect.poll(() => getsSeen(mock, /^\/admin\/students$/).some((r) => r.query.page === "2"), { message: "reload keeps page 2" }).toBe(true);
    await expect(rowWith(page, TID.studentRow, "Qamock Student 021")).toBeVisible();

    const box = searchInput(page);
    await waitHydrated(box);
    await box.fill("Student 044");
    await box.press("Enter");
    await expect.poll(() => searchParams(page).get("q")).toBe("Student 044");
    await expect(rows(page, TID.studentRow)).toHaveCount(1);
    expect(searchParams(page).get("page") ?? "1", "a new search starts at page 1").toBe("1");
  });

  test("enquiries: status filter → ?status=NEW and GET status=NEW; a URL with ?status&q is applied on load", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin/enquiries", TID.enquiryRow);
    await expect(rows(page, TID.enquiryRow)).toHaveCount(4);
    await waitHydrated(main(page).getByTestId(TID.statusFilter).first());
    await chooseStatus(page, "NEW");
    await expect.poll(() => searchParams(page).get("status")).toBe("NEW");
    await expect.poll(() => getsSeen(mock, /^\/admin\/enquiries$/).some((r) => r.query.status === "NEW")).toBe(true);
    await expect(rows(page, TID.enquiryRow)).toHaveCount(2);

    mock.seen.length = 0;
    await open(page, "/admin/enquiries?status=CLOSED&q=Enquirer", TID.enquiryRow);
    await expect.poll(() => getsSeen(mock, /^\/admin\/enquiries$/).some((r) => r.query.status === "CLOSED" && r.query.q === "Enquirer")).toBe(true);
    await expect(rows(page, TID.enquiryRow)).toHaveCount(1);
    await expect(searchInput(page)).toHaveValue("Enquirer");
  });
});

/* ============================================================== stamp orders */

test.describe("Stamp orders (mocked) @phase6", () => {
  test("only the transitions allowed by STAMP_ORDER_FLOW are offered; CONFIRMED sends one PATCH", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin/stamp-orders", TID.stampOrderRow);
    // Design (frontend): each row has a View button; the status actions are in the order's detail dialog.
    const openDetail = async (orderNo: string) => {
      const row = rowWith(page, TID.stampOrderRow, orderNo);
      await expect(row).toBeVisible();
      const view = row.getByTestId("stamp-order-view");
      await waitHydrated(view);
      await view.click();
      const detail = page.getByTestId("stamp-order-detail").filter({ visible: true }).first();
      await expect(detail).toBeVisible();
      return detail;
    };
    const closeDetail = async () => {
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("stamp-order-detail").filter({ visible: true })).toHaveCount(0);
    };
    for (const o of mock.stampOrders) {
      const detail = await openDetail(o.orderNo);
      const offered = await orderActions(detail).evaluateAll((els) => els.map((e) => e.getAttribute("data-to") ?? "").sort());
      expect(offered, `${o.orderNo} (${o.status})`).toEqual([...STAMP_ORDER_FLOW[o.status]].sort());
      await closeDetail();
    }
    const newOrder = mock.stampOrders.find((o) => o.status === "NEW")!;
    const detail = await openDetail(newOrder.orderNo);
    // The detail is itself a dialog, so clickMaybeConfirm would press a second button in it; CONFIRMED needs no confirm step.
    await detail.locator(`[data-testid="${TID.orderAction}"][data-to="CONFIRMED"]`).first().click();
    await expect.poll(() => writesSeen(mock, "PATCH", /^\/admin\/stamp-orders\//).length).toBe(1);
    expect(writesSeen(mock, "PATCH")[0]).toMatchObject({ path: `/admin/stamp-orders/${newOrder.id}`, body: { status: "CONFIRMED" } });
    await expect.poll(async () => (await orderActions(detail).evaluateAll((els) => els.map((e) => e.getAttribute("data-to")).sort())).join(",")).toBe("CANCELLED,READY");
    await closeDetail();
    await expect(rowWith(page, TID.stampOrderRow, newOrder.orderNo)).toContainText(/confirmed/i);
  });
});

/* ============================================================== notifications (admin) */

test.describe("Send notification (mocked) @phase6", () => {
  test("audience ALL asks for confirmation first; Cancel sends nothing; Confirm sends once", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin/notifications", TID.notificationForm);
    const form = main(page).getByTestId(TID.notificationForm);
    await waitHydrated(field(form, "title"));
    await setField(form, "audience", "ALL");
    await field(form, "title").fill("Holiday notice");
    await field(form, "body").fill("The institute is closed on Monday.");
    await submitIn(form).click();
    const d = dialogBox(page);
    await expect(d).toBeVisible();
    await expect(d).toContainText(ALL_CONFIRM_TEXT);
    expect(writesSeen(mock, "POST", /^\/admin\/notifications$/), "nothing sent before confirming").toHaveLength(0);
    await cancelIn(d).click();
    await expect(d).toBeHidden();
    expect(writesSeen(mock, "POST", /^\/admin\/notifications$/)).toHaveLength(0);

    await submitIn(form).click();
    await confirmIn(dialogBox(page)).click();
    await expect.poll(() => writesSeen(mock, "POST", /^\/admin\/notifications$/).length).toBe(1);
    const sent = writesSeen(mock, "POST", /^\/admin\/notifications$/)[0].body;
    expect(sendNotificationSchema.safeParse(sent).success, JSON.stringify(sent)).toBe(true);
    expect(sent).toMatchObject({ audience: "ALL", title: "Holiday notice" });
    await expect(main(page).getByText(SENT_TEXT).first()).toBeVisible();
    await expect(main(page).getByTestId(TID.notificationHistory)).toContainText("Holiday notice");
  });

  test("audience STUDENT needs a Reg No (client message, nothing sent); with one it sends", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin/notifications", TID.notificationForm);
    const form = main(page).getByTestId(TID.notificationForm);
    await waitHydrated(field(form, "title"));
    await setField(form, "audience", "STUDENT");
    await field(form, "title").fill("Fee reminder");
    await field(form, "body").fill("Please pay the second instalment.");
    await submitIn(form).click();
    await expect(form.getByText(FORM_TEXT.regNo).first()).toBeVisible();
    expect(writesSeen(mock, "POST", /^\/admin\/notifications$/)).toHaveLength(0);
    await field(form, "regNo").fill("VCS26-000999");
    await submitIn(form).click();
    const d = dialogBox(page);
    if (await d.isVisible({ timeout: 1_000 }).catch(() => false)) await confirmIn(d).click();
    await expect.poll(() => writesSeen(mock, "POST", /^\/admin\/notifications$/).length).toBe(1);
    expect(writesSeen(mock, "POST")[0].body).toMatchObject({ audience: "STUDENT", regNo: "VCS26-000999" });
  });
});

/* ============================================================== users */

test.describe("Users (mocked) @phase6", () => {
  test("add user: dialog validates (password ≥ 12) before sending; valid → one POST, new row", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin/users", TID.userRow);
    await expect(rows(page, TID.userRow)).toHaveCount(2);
    const add = main(page).getByTestId(TID.addUser).first();
    await waitHydrated(add);
    await add.click();
    const d = dialogBox(page);
    await expect(d).toBeVisible();
    await field(d, "email").fill("qa+newstaff@example.test");
    await setField(d, "role", "STAFF");
    await field(d, "password").fill("short");
    await submitIn(d).click();
    await expect(d.getByText(FORM_TEXT.passwordShort).first()).toBeVisible();
    expect(writesSeen(mock, "POST", /^\/admin\/users$/)).toHaveLength(0);
    await field(d, "password").fill("A-much-longer-password-42");
    await submitIn(d).click();
    await expect.poll(() => writesSeen(mock, "POST", /^\/admin\/users$/).length).toBe(1);
    expect(createStaffSchema.safeParse(writesSeen(mock, "POST")[0].body).success).toBe(true);
    await expect(rows(page, TID.userRow)).toHaveCount(3);
    await expect(rowWith(page, TID.userRow, "qa+newstaff@example.test")).toBeVisible();
  });

  test("delete user asks for confirmation; my own row cannot be deleted", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin/users", TID.userRow);
    const me = mock.users.find((u) => u.isMe)!;
    const other = mock.users.find((u) => !u.isMe)!;
    const mine = rowWith(page, TID.userRow, me.email);
    const del = /delete|remove/i;
    const myDelete = mine.getByRole("button", { name: del });
    expect((await myDelete.count()) === 0 || (await myDelete.first().isDisabled()), "own row: no enabled delete").toBe(true);

    const row = rowWith(page, TID.userRow, other.email);
    const btn = rowButton(row, del);
    await waitHydrated(btn);
    await btn.click();
    const d = dialogBox(page);
    await expect(d).toBeVisible();
    await expect(d).toContainText(other.email);
    await cancelIn(d).click();
    expect(writesSeen(mock, "DELETE")).toHaveLength(0);
    await btn.click();
    await confirmIn(dialogBox(page)).click();
    await expect.poll(() => writesSeen(mock, "DELETE").map((r) => r.path)).toEqual([`/admin/users/${other.id}`]);
    await expect(rows(page, TID.userRow)).toHaveCount(1);
    expect(MOCK_ME_ID).toBe(me.id);
  });
});

/* ============================================================== student detail */

test.describe("Student detail (mocked) @phase6", () => {
  test("shows the masked Aadhaar only; Unlock sends POST /admin/students/<id>/unlock", async ({ page }) => {
    const mock = await setup(page);
    await open(page, studentPath(MOCK_STUDENT_ID), TID.unlock);
    await expect(main(page)).toContainText("XXXX XXXX 4321");
    await clickMaybeConfirm(page, main(page).getByTestId(TID.unlock).first());
    await expect.poll(() => writesSeen(mock, "POST").map((r) => r.path)).toEqual([`/admin/students/${MOCK_STUDENT_ID}/unlock`]);
  });
});

/* ============================================================== courses */

test.describe("Courses (mocked) @phase6", () => {
  test("new course: slug editable, empty form refused on the client, valid form → one POST, new row", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin/courses", TID.courseRow);
    const add = main(page).getByTestId(TID.addCourse).first();
    await waitHydrated(add);
    await add.click();
    const form = page.getByTestId(TID.courseForm).filter({ visible: true }).first();
    await expect(form).toBeVisible();
    expect(await isLocked(field(form, "slug")), "new course: slug editable").toBe(false);
    await submitIn(form).click();
    await expect(form.getByText(FORM_TEXT.nameRequired).or(form.getByText(FORM_TEXT.slugFormat)).first()).toBeVisible();
    expect(writesSeen(mock, "POST", /^\/admin\/courses$/)).toHaveLength(0);
    await field(form, "slug").fill("qa-new-course");
    await field(form, "name").fill("QA New Course");
    await field(form, "nameHi").fill("नया कोर्स");
    await setField(form, "category", "BASIC");
    await field(form, "durationMonths").fill("3");
    await field(form, "fee").fill("1500");
    await field(form, "description").fill("A course created by the mocked UI test.");
    await submitIn(form).click();
    await expect.poll(() => writesSeen(mock, "POST", /^\/admin\/courses$/).length).toBe(1);
    const body = writesSeen(mock, "POST", /^\/admin\/courses$/)[0].body;
    expect(courseSchema.safeParse(body).success, JSON.stringify(body)).toBe(true);
    await expect(main(page).locator(`[data-testid="${TID.courseRow}"][data-slug="qa-new-course"]`)).toBeVisible();
  });

  test("edit course: slug is locked; save sends PATCH /admin/courses/<slug>; inactive rows are marked", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin/courses", TID.courseRow);
    const c = mock.courses[0];
    await expect(main(page).locator(`[data-testid="${TID.courseRow}"][data-active="false"]`)).toHaveCount(mock.courses.filter((x) => !x.isActive).length);
    const row = main(page).locator(`[data-testid="${TID.courseRow}"][data-slug="${c.slug}"]`);
    const edit = rowButton(row, /edit/i);
    await waitHydrated(edit);
    await edit.click();
    const form = page.getByTestId(TID.courseForm).filter({ visible: true }).first();
    // Locked on edit: either a read-only/disabled input or plain text (course-slug-locked) showing the slug.
    const lockedText = form.getByTestId("course-slug-locked");
    if (await lockedText.count()) {
      await expect(lockedText).toContainText(c.slug);
      await expect(form.locator('[name="slug"]:not([readonly]):not([disabled])')).toHaveCount(0);
    } else {
      await expect(field(form, "slug")).toHaveValue(c.slug);
      expect(await isLocked(field(form, "slug")), "slug locked on edit").toBe(true);
    }
    // The stateful mock updates `c` itself, so keep the new name before saving.
    const edited = `${c.name} (edited)`;
    await field(form, "name").fill(edited);
    await submitIn(form).click();
    await expect.poll(() => writesSeen(mock, "PATCH").map((r) => r.path)).toEqual([`/admin/courses/${c.slug}`]);
    expect(writesSeen(mock, "PATCH")[0].body).toMatchObject({ name: edited });
  });
});

/* ============================================================== exams + questions */

test.describe("Exams and questions (mocked) @phase6", () => {
  test("exam list: one row per course; an exam without questions has the badge", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin/exams", TID.examRow);
    await expect(rows(page, TID.examRow)).toHaveCount(mock.exams.length);
    const empty = mock.exams.find((e) => e.activeQuestions === 0)!;
    const row = main(page).locator(`[data-testid="${TID.examRow}"][data-course="${empty.courseSlug}"]`);
    await expect(row.getByTestId(TID.noQuestions)).toBeVisible();
    const full = mock.exams.find((e) => e.activeQuestions > 0)!;
    await expect(main(page).locator(`[data-testid="${TID.examRow}"][data-course="${full.courseSlug}"]`).getByTestId(TID.noQuestions)).toHaveCount(0);
  });

  test("question form: required text, 4 different options; valid → one POST passing questionSchema", async ({ page }) => {
    const mock = await setup(page);
    await open(page, questionsPath(MOCK_EXAM_ID), TID.questionRow);
    await expect(main(page).locator(`[data-testid="${TID.questionRow}"][data-used]`).first()).toBeAttached();
    const add = main(page).getByTestId(TID.addQuestion).first();
    await waitHydrated(add);
    await add.click();
    const form = page.getByTestId(TID.questionForm).filter({ visible: true }).first();
    await expect(form).toBeVisible();
    await submitIn(form).click();
    await expect(form.getByText(FORM_TEXT.questionRequired).first()).toBeVisible();
    expect(writesSeen(mock, "POST")).toHaveLength(0);
    await field(form, "text").fill("Which key copies text?");
    const opts = optionInputs(form);
    await expect(opts).toHaveCount(4);
    for (const [i, v] of ["Ctrl+C", "ctrl+c", "Ctrl+V", "Ctrl+X"].entries()) await opts.nth(i).fill(v);
    await setField(form, "correctIndex", "0");
    await submitIn(form).click();
    await expect(form.getByText(FORM_TEXT.optionsDifferent).first()).toBeVisible();
    expect(writesSeen(mock, "POST")).toHaveLength(0);
    await opts.nth(1).fill("Ctrl+Z");
    await submitIn(form).click();
    await expect.poll(() => writesSeen(mock, "POST", /\/questions$/).length).toBe(1);
    const body = writesSeen(mock, "POST", /\/questions$/)[0].body;
    expect(questionSchema.safeParse(body).success, JSON.stringify(body)).toBe(true);
    expect(body).toMatchObject({ text: "Which key copies text?", options: ["Ctrl+C", "Ctrl+Z", "Ctrl+V", "Ctrl+X"], correctIndex: 0 });
    await expect(rowWith(page, TID.questionRow, "Which key copies text?")).toBeVisible();
  });
});

/* ============================================================== CSV import */

async function chooseCsv(page: Page, text: string): Promise<void> {
  const box = main(page).getByTestId(TID.csvImport).first();
  const input = box.locator('input[type="file"]').first();
  await waitHydrated(input);
  const auto = page
    .waitForRequest((r) => r.method() === "POST" && r.url().includes("/questions/import"), { timeout: 2_000 })
    .then(() => true)
    .catch(() => false);
  await input.setInputFiles(csvFile(text));
  if (!(await auto)) await box.getByRole("button", { name: /preview|check|validate|upload|import/i }).first().click();
}

test.describe("CSV question import (mocked) @phase6", () => {
  test("choose a file → dry-run preview with counts → Commit sends the real import", async ({ page }) => {
    const mock = await setup(page);
    await open(page, questionsPath(MOCK_EXAM_ID), TID.questionRow);
    await expect(main(page).getByTestId(TID.csvTemplate).first()).toBeVisible();
    await expect(main(page).getByTestId(TID.csvExport).first()).toBeVisible();
    await chooseCsv(page, questionCsv([qRow("1"), qRow("2"), qRow("3")]));
    await expect.poll(() => writesSeen(mock, "POST", /\/questions\/import$/).map((r) => r.query.dryRun)).toEqual(["1"]);
    const preview = main(page).getByTestId(TID.csvPreview);
    await expect(preview).toBeVisible();
    await expect(preview).toContainText("3");
    await expect(preview).toContainText("Imported question 1?");
    const commit = main(page).getByTestId(TID.csvCommit).first();
    await commit.click();
    await expect.poll(() => writesSeen(mock, "POST", /\/questions\/import$/).length).toBe(2);
    const real = writesSeen(mock, "POST", /\/questions\/import$/)[1];
    expect(real.query.dryRun ?? "0", "the commit is not a dry run").not.toBe("1");
    await expect(main(page).getByText(IMPORTED_TEXT).first()).toBeVisible();
  });

  test("422 with row errors: every 'row N' message shown, no Commit", async ({ page }) => {
    const fields = { "row 3": "Correct answer must be A, B, C or D", "row 5": "Option B is required" };
    const mock = await setup(page, "ADMIN", {
      importAnswer: () => ({ status: 422, body: { error: { code: "VALIDATION_FAILED", message: "The file has errors", fields } } }),
    });
    await open(page, questionsPath(MOCK_EXAM_ID), TID.questionRow);
    await chooseCsv(page, questionCsv([qRow("1"), qRow("2", { correct: "E" })]));
    const errors = main(page).getByTestId(TID.csvErrors);
    await expect(errors).toBeVisible();
    for (const [k, v] of Object.entries(fields)) {
      await expect(errors).toContainText(new RegExp(k, "i"));
      await expect(errors).toContainText(v);
    }
    const commit = main(page).getByTestId(TID.csvCommit);
    expect((await commit.count()) === 0 || (await commit.first().isDisabled()), "no enabled Commit after errors").toBe(true);
    expect(writesSeen(mock, "POST", /\/questions\/import$/).filter((r) => r.query.dryRun !== "1")).toHaveLength(0);
  });
});

/* ============================================================== gallery */

test.describe("Gallery (mocked) @phase6", () => {
  test("delete asks for confirmation; Cancel keeps it; Confirm sends DELETE and removes it", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin/gallery", TID.galleryItem);
    await expect(main(page).getByTestId(TID.galleryUpload).first()).toBeVisible();
    await expect(rows(page, TID.galleryItem)).toHaveCount(2);
    const firstId = mock.gallery[0].id;
    const item = rows(page, TID.galleryItem).first();
    await expect(item).toContainText(mock.gallery[0].caption);
    const del = rowButton(item, /delete|remove/i);
    await waitHydrated(del);
    await del.click();
    await cancelIn(dialogBox(page)).click();
    expect(writesSeen(mock, "DELETE")).toHaveLength(0);
    await expect(rows(page, TID.galleryItem)).toHaveCount(2);
    await del.click();
    await confirmIn(dialogBox(page)).click();
    await expect.poll(() => writesSeen(mock, "DELETE").map((r) => r.path)).toEqual([`/admin/gallery/${firstId}`]);
    await expect(rows(page, TID.galleryItem)).toHaveCount(1);
  });
});

/* ============================================================== settings */

test.describe("Settings forms (mocked) @phase6", () => {
  test("bank form: invalid IFSC / account no shown, nothing sent; valid → PUT passing bankDetailsSchema", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin/settings", TID.bankForm);
    const form = main(page).getByTestId(TID.bankForm);
    await waitHydrated(field(form, "ifsc"));
    await field(form, "ifsc").fill("BAD");
    await field(form, "accountNo").fill("12ab");
    await submitIn(form).click();
    await expect(form.getByText(FORM_TEXT.ifsc).first()).toBeVisible();
    await expect(form.getByText(FORM_TEXT.accountNo).first()).toBeVisible();
    expect(writesSeen(mock, "PUT")).toHaveLength(0);
    await field(form, "ifsc").fill("SBIN0001234");
    await field(form, "accountNo").fill("123456789012");
    await submitIn(form).click();
    await expect.poll(() => writesSeen(mock, "PUT", /\/settings\/bank$/).length).toBe(1);
    const body = writesSeen(mock, "PUT", /\/settings\/bank$/)[0].body;
    expect(bankDetailsSchema.safeParse(body).success, JSON.stringify(body)).toBe(true);
    expect(body).toMatchObject({ ifsc: "SBIN0001234", accountNo: "123456789012" });
  });

  test("contact form: invalid phone shown, nothing sent; valid → PUT passing contactSettingsSchema", async ({ page }) => {
    const mock = await setup(page);
    await open(page, "/admin/settings", TID.contactForm);
    const form = main(page).getByTestId(TID.contactForm);
    const phone = form.locator('input[name^="phones"]').first();
    await waitHydrated(phone);
    await phone.fill("12345");
    await submitIn(form).click();
    await expect(form.getByText(FORM_TEXT.mobile).first()).toBeVisible();
    expect(writesSeen(mock, "PUT")).toHaveLength(0);
    await phone.fill("9876512345");
    await submitIn(form).click();
    await expect.poll(() => writesSeen(mock, "PUT", /\/settings\/contact$/).length).toBe(1);
    const body = writesSeen(mock, "PUT", /\/settings\/contact$/)[0].body;
    expect(contactSettingsSchema.safeParse(body).success, JSON.stringify(body)).toBe(true);
    expect((body as { phones: string[] }).phones[0]).toBe("9876512345");
  });
});

/* ============================================================== student notifications */

test.describe("Student notifications page (mocked) @phase6", () => {
  // Design (frontend): opening the page marks the unread ones on screen as read ({ids}); they keep the "New"
  // label for this visit and the menu badge clears. "Mark all as read" then marks everything ({all: true}).
  test("opening marks the shown unread ones read ({ids}), badge clears; Mark all read sends {all: true}", async ({ page }) => {
    const mock = await setup(page, "STUDENT");
    const unreadIds = mock.myNotifications.filter((n) => !n.readAt).map((n) => n.id).sort();
    await open(page, NOTIFICATIONS_PAGE, TID.notificationItem);
    await expect(notificationItems(page)).toHaveCount(3);
    await expect(notificationItems(page, false)).toHaveCount(2);
    await expect(notificationItems(page, true)).toHaveCount(1);
    await expect
      .poll(() => writesSeen(mock, "POST", /^\/me\/notifications\/read$/).map((r) => [...((r.body as { ids?: string[] }).ids ?? [])].sort()))
      .toEqual([unreadIds]);
    await expect(page.getByTestId(TID.unreadBadge).filter({ visible: true })).toHaveCount(0);
    const btn = main(page).getByTestId(TID.markAllRead).first();
    await waitHydrated(btn);
    await btn.click();
    await expect.poll(() => writesSeen(mock, "POST", /^\/me\/notifications\/read$/).map((r) => r.body).slice(1)).toEqual([{ all: true }]);
    await expect(notificationItems(page, false)).toHaveCount(0);
    await expect(notificationItems(page, true)).toHaveCount(3);
    await expect
      .poll(async () => {
        const b = page.getByTestId(TID.unreadBadge);
        if ((await b.count()) === 0) return "gone";
        const t = ((await b.first().textContent()) ?? "").trim();
        return t === "" || t === "0" || !(await b.first().isVisible()) ? "gone" : t;
      })
      .toBe("gone");
  });

  test("no notifications → empty state, no badge", async ({ page }) => {
    await setup(page, "STUDENT", { myNotifications: [] });
    await open(page, NOTIFICATIONS_PAGE);
    await expect(notificationItems(page)).toHaveCount(0);
    await expect(main(page).getByText(/no notifications|nothing (new|here)|all caught up/i).first()).toBeVisible();
    await expect(page.getByTestId(TID.unreadBadge).filter({ visible: true }).filter({ hasText: /[1-9]/ })).toHaveCount(0);
  });
});

/* ============================================================== layout */

test.describe("Admin pages fit the screen (mocked) @phase6", () => {
  for (const p of [...PAGE_READY, { path: NOTIFICATIONS_PAGE, ready: TID.notificationItem, adminOnly: false }]) {
    test(`no horizontal overflow: ${p.path}`, async ({ page }) => {
      await setup(page, p.path === NOTIFICATIONS_PAGE ? "STUDENT" : "ADMIN");
      await open(page, p.path, p.ready);
      expect(await horizontalOverflow(page), `${p.path} scrolls sideways`).toBeLessThanOrEqual(1);
    });
  }
});
