import type { MeDto, ProfileDto } from "@vc/shared";
import { ALLOW_WRITES, WEB_URL, WRITES_SKIP_REASON } from "../support/env";
import { TINY_PNG } from "../support/phase1";
import {
  AuthClient,
  BUTTON,
  REG_NO_IN_TEXT,
  expect,
  fillRegisterForm,
  firstName,
  loginViaUi,
  logoutViaUi,
  mailCount,
  main,
  mainButton,
  maskedAadhaar,
  newPassword,
  newStudentSeed,
  pathOf,
  submitOtp,
  test,
  waitForCode, expectEmailShown } from "../support/phase2";

/**
 * Phase 2 student journeys through the real UI (desktop + mobile). They create accounts, so the whole file is
 * gated by ALLOW_WRITES=1 (the write guard also requires a local DB, in-memory uploads and MAIL_DRIVER=outbox).
 * Codes are read from GET /dev/outbox. Controls are located by their `name` (schema field names).
 */

test.describe("Student journeys (UI, real API) @phase2", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("register with photo → OTP from outbox → /dashboard with Reg ID → logout → login by email → logout → login by Reg No", async ({ page, request }) => {
    test.setTimeout(90_000);
    const s = newStudentSeed("journey");

    // 1. Register (step 1) with a photo.
    await page.goto("/register");
    await fillRegisterForm(page, s);
    const regRes = page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/auth/register"));
    await mainButton(page, BUTTON.register).click();
    expect((await regRes).status()).toBe(201);

    // 2. OTP step on the same page shows the email; code from the outbox.
    await expect(main(page)).toContainText(s.email);
    const code = await waitForCode(request, s.email);
    await submitOtp(page, code, "/auth/register/verify");

    // 3. Lands on /dashboard with the new Reg ID, name in the header.
    await page.waitForURL((u) => u.pathname === "/dashboard", { timeout: 15_000 });
    const regNoText = main(page).getByText(REG_NO_IN_TEXT).first();
    await expect(regNoText).toBeVisible();
    const regNo = ((await regNoText.textContent()) ?? "").match(REG_NO_IN_TEXT)![0];
    const me = (await (await page.request.get(`${WEB_URL}/api/v1/auth/me`)).json()) as MeDto;
    expect(me.regNo).toBe(regNo);
    await expect(page.getByRole("banner")).toContainText(firstName(s));
    // Aadhaar only masked on the page.
    expect(await page.content()).not.toContain(s.aadhaar);

    // 4. Logout → back to the public site; /dashboard is protected again.
    await logoutViaUi(page);
    await expect.poll(() => pathOf(page)).not.toMatch(/^\/dashboard/);
    expect((await page.request.get(`${WEB_URL}/api/v1/auth/me`)).status()).toBe(401);
    await page.goto("/dashboard");
    await page.waitForURL((u) => u.pathname === "/login");

    // 5. Login by email.
    await loginViaUi(page, s.email, s.password);
    await page.waitForURL((u) => u.pathname === "/dashboard");
    await expect(main(page)).toContainText(regNo);
    await logoutViaUi(page);

    // 6. Login by Reg No.
    await loginViaUi(page, regNo, s.password);
    await page.waitForURL((u) => u.pathname === "/dashboard");
    await expect(main(page)).toContainText(regNo);
  });

  test("register/verify?email= survives a reload and verifies", async ({ page, request }) => {
    const s = newStudentSeed("reload");
    const client = new AuthClient(request);
    expect((await client.register(s)).status()).toBe(201);
    const code = await waitForCode(request, s.email);
    await page.goto(`/register/verify?email=${encodeURIComponent(s.email)}`);
    await expectEmailShown(page, s.email);
    await page.reload();
    await submitOtp(page, code, "/auth/register/verify");
    await page.waitForURL((u) => u.pathname === "/dashboard", { timeout: 15_000 });
    await expect(main(page).getByText(REG_NO_IN_TEXT).first()).toBeVisible();
  });

  test("wrong OTP shows an error and stays on the OTP step", async ({ page, request }) => {
    const s = newStudentSeed("wrongotp");
    expect((await new AuthClient(request).register(s)).status()).toBe(201);
    const code = await waitForCode(request, s.email);
    await page.goto(`/register/verify?email=${encodeURIComponent(s.email)}`);
    const bad = code === "000000" ? "111111" : "000000";
    await submitOtp(page, bad, "/auth/register/verify");
    await expect(main(page).getByRole("alert").or(main(page).getByText(/invalid|incorrect|wrong|expired/i)).first()).toBeVisible();
    expect(pathOf(page)).toMatch(/^\/register/);
  });

  test("login with a wrong password shows a generic error and stays on /login", async ({ page, student }) => {
    await page.context().clearCookies();
    await loginViaUi(page, student.email, "Wrong-pass-123");
    await expect(main(page).getByRole("alert").or(main(page).getByText(/invalid|incorrect|wrong/i)).first()).toBeVisible();
    expect(pathOf(page)).toBe("/login");
  });

  test("logged in: /login → /dashboard; header shows the name and Logout", async ({ page, student }) => {
    await page.goto("/login");
    await page.waitForURL((u) => u.pathname === "/dashboard");
    await expect(page.getByRole("banner")).toContainText(firstName(student));
    const menu = page.getByRole("button", { name: /menu/i }).first();
    if (await menu.isVisible().catch(() => false)) await menu.click();
    await expect(
      page.getByRole("button", { name: BUTTON.logout }).or(page.getByRole("link", { name: BUTTON.logout })).filter({ visible: true }).first(),
    ).toBeVisible();
  });

  test("login honours a same-site ?next= and ignores off-site ones (open redirect)", async ({ page, student }) => {
    const evil: string[] = [];
    await page.route((u) => u.hostname === "evil.test" || u.hostname.endsWith(".evil.test"), (r) => {
      evil.push(r.request().url());
      return r.abort();
    });
    await page.context().clearCookies();
    await loginViaUi(page, student.email, student.password, `/login?next=${encodeURIComponent("/dashboard/profile")}`);
    await page.waitForURL((u) => u.pathname === "/dashboard/profile");

    for (const next of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)", "https:evil.test"]) {
      // Leave the dashboard first: once its cookie is gone it redirects itself to /login and would cancel our navigation.
      await page.goto("about:blank");
      await page.context().clearCookies();
      await loginViaUi(page, student.email, student.password, `/login?next=${encodeURIComponent(next)}`);
      await page.waitForURL((u) => u.pathname.startsWith("/dashboard"), { timeout: 15_000 });
      expect(new URL(page.url()).origin, `next=${next}`).toBe(WEB_URL);
    }
    expect(evil, "the browser must never request evil.test").toEqual([]);
  });

  test("forgot password (3 steps) → old password fails, new one works", async ({ page, student, request }) => {
    test.setTimeout(90_000);
    await page.context().clearCookies();
    const next = newPassword();
    const before = await mailCount(request, student.email);

    await page.goto("/forgot-password");
    await main(page).locator('[name="email"]').fill(student.email);
    await mainButton(page, BUTTON.sendCode).click();
    const code = await waitForCode(request, student.email, before);
    await submitOtp(page, code, "/auth/password/verify");

    await main(page).locator('[name="password"]').first().fill(next);
    await main(page).locator('[name="confirmPassword"]').first().fill(next);
    const resetRes = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/auth/password/reset"));
    await mainButton(page, BUTTON.resetPassword).click();
    expect((await resetRes).status()).toBe(200);
    await expect(main(page).getByText(/password (has been |was )?(reset|changed|updated)|success/i).first()).toBeVisible();

    // Old password → error on /login; new password → dashboard.
    await loginViaUi(page, student.email, student.password);
    await expect(main(page).getByRole("alert").or(main(page).getByText(/invalid|incorrect|wrong/i)).first()).toBeVisible();
    expect(pathOf(page)).toBe("/login");
    await loginViaUi(page, student.email, next);
    await page.waitForURL((u) => u.pathname === "/dashboard");
  });

  test("change password on /dashboard/password → old fails, new works", async ({ page, student, playwright }) => {
    const next = newPassword();
    await page.goto("/dashboard/password");
    await main(page).locator('[name="current"]').fill(student.password);
    await main(page).locator('[name="next"]').fill(next);
    await main(page).locator('[name="confirm"]').fill(next);
    const res = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/me/password"));
    await mainButton(page, BUTTON.changePassword).click();
    expect((await res).status()).toBe(200);
    await expect(main(page).getByText(/password (has been |was )?(changed|updated)|success/i).first()).toBeVisible();

    // A separate request context, so the browser session is not affected.
    const ctx = await playwright.request.newContext();
    const c = new AuthClient(ctx, WEB_URL);
    expect((await c.login(student.email, student.password)).status()).toBe(401);
    expect((await c.login(student.email, next)).status()).toBe(200);
    await ctx.dispose();
  });

  test("change password: wrong current password shows an error", async ({ page, student }) => {
    const next = newPassword();
    await page.goto("/dashboard/password");
    await main(page).locator('[name="current"]').fill("Not-my-password-1");
    await main(page).locator('[name="next"]').fill(next);
    await main(page).locator('[name="confirm"]').fill(next);
    await mainButton(page, BUTTON.changePassword).click();
    await expect(main(page).getByRole("alert").or(main(page).getByText(/incorrect|wrong|invalid/i)).first()).toBeVisible();
  });

  test("edit profile: changes persist; email/Aadhaar/Reg No read-only; Aadhaar masked; stored XSS not executed", async ({ page, student }) => {
    await page.goto("/dashboard/profile");
    const m = main(page);
    // The profile opens read-only; "Edit Profile" shows the form.
    const openEditor = async () => {
      await m.getByRole("button", { name: /edit profile/i }).click();
      await expect(m.locator('[name="fullName"]')).toBeVisible();
    };
    await expect(m).toContainText(student.fullName);
    await expect(m).toContainText(maskedAadhaar(student.aadhaar));
    await expect(m).toContainText(student.regNo);
    expect(await page.content()).not.toContain(student.aadhaar);
    await openEditor();
    await expect(m.locator('[name="fullName"]')).toHaveValue(student.fullName);
    // Not editable by the student: either not a field at all, or read-only/disabled.
    for (const name of ["email", "aadhaar", "regNo"]) {
      const f = m.locator(`[name="${name}"]`);
      if (await f.count()) expect(await f.first().isEditable(), `${name} must not be editable`).toBe(false);
    }

    const xss = `[QA automated test] <img src=x onerror="window.__xss=1"> Seohara`;
    await m.locator('[name="mobile"]').fill("8123456789");
    await m.locator('[name="district"]').fill("Moradabad");
    await m.locator('[name="address"]').fill(xss);
    const res = page.waitForResponse((r) => r.request().method() === "PATCH" && r.url().includes("/me/profile"));
    await mainButton(page, BUTTON.save).click();
    expect((await res).status()).toBe(200);
    await expect(m.getByText(/saved|updated|success/i).first()).toBeVisible();

    await page.reload();
    await openEditor();
    await expect(m.locator('[name="mobile"]')).toHaveValue("8123456789");
    await expect(m.locator('[name="district"]')).toHaveValue("Moradabad");
    await expect(m.locator('[name="address"]')).toHaveValue(xss);
    await page.goto("/dashboard");
    await expect(main(page)).toContainText(/8123456789|81234 56789/); // shown as +91 81234 56789
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    const p = (await (await page.request.get(`${WEB_URL}/api/v1/me/profile`)).json()) as ProfileDto;
    expect(p.email).toBe(student.email);
  });

  test("change photo on the profile page → POST /me/photo 200 and the profile has the new photoUrl", async ({ page, student }) => {
    await page.goto("/dashboard/profile");
    const isPhotoPost = (r: { request(): { method(): string }; url(): string }) => r.request().method() === "POST" && r.url().includes("/me/photo");
    const res = page.waitForResponse(isPhotoPost, { timeout: 20_000 });
    const auto = page.waitForRequest((r) => r.method() === "POST" && r.url().includes("/me/photo"), { timeout: 2_000 }).then(() => true).catch(() => false);
    await main(page).locator('input[type="file"]').first().setInputFiles({ name: "new-photo.png", mimeType: "image/png", buffer: TINY_PNG });
    // The upload may start when the file is chosen, or need an Upload/Save button.
    if (!(await auto)) await main(page).getByRole("button", { name: /^(upload|save|change|update)/i }).first().click();
    const r = await res;
    expect(r.status(), await r.text()).toBe(200);
    const { photoUrl } = (await r.json()) as { photoUrl: string };
    const p = (await (await page.request.get(`${WEB_URL}/api/v1/me/profile`)).json()) as ProfileDto;
    expect(p.photoUrl).toBe(photoUrl);
    expect(student.regNo).toBeTruthy();
  });
});
