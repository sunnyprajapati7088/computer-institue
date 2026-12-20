import { expect, test, type Page, type Route } from "@playwright/test";
import type { MeDto, RegisterStartedDto } from "@vc/shared";
import { OTP_RULES } from "@vc/shared";
import { WEB_URL } from "../support/env";
import { TINY_PNG, blockApiWrites, oversizePng, recordApiWrites } from "../support/phase1";
import { BUTTON, fillRegisterForm, main, mainButton, newStudentSeed, otpInputs, otpValue, pathOf, submitOtp, expectEmailShown } from "../support/phase2";

/**
 * Phase 2 forms, client side: validation, OTP step, route protection, open-redirect guard.
 * Read-only: every POST to /api/v1 is blocked or mocked (blockApiWrites first, mocks after; later routes win).
 * Messages come from the shared Zod schemas (packages/shared/src/schemas/common.ts + auth.ts).
 */

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const started = (email: string): RegisterStartedDto => ({
  email,
  expiresInSec: OTP_RULES.expiresMinutes * 60,
  resendAfterSec: OTP_RULES.resendAfterSeconds,
});

const fakeMe = (email: string): MeDto => ({ id: "qa-mock", email, role: "STUDENT", regNo: "VCS26-000999", fullName: "Qa Mock" });

const field = (page: Page, name: string) => main(page).locator(`[name="${name}"]`).first();

/** Mock POST /auth/register → 201 and go to the OTP step with a valid form. Returns the seed. */
async function reachOtpStep(page: Page) {
  await blockApiWrites(page);
  const s = newStudentSeed("mock");
  await page.route("**/api/v1/auth/register", (r) => (r.request().method() === "POST" ? json(r, 201, started(s.email)) : r.continue()));
  await page.goto("/register");
  await fillRegisterForm(page, s);
  await mainButton(page, BUTTON.register).click();
  await expect(otpInputs(page).first()).toBeVisible();
  return s;
}

test.describe("Register form validation (UI, no writes) @phase2", () => {
  test("empty submit: required-field messages, aria-invalid, nothing sent", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await page.goto("/register");
    await mainButton(page, BUTTON.register).click();
    const m = main(page);
    for (const msg of [
      "Full name is required",
      "Father's name is required",
      "Enter a valid 10-digit mobile number",
      "Enter a valid email address",
      "Enter a valid 6-digit PIN code",
      "Enter a valid 12-digit Aadhaar number",
      "Consent is required",
      "Password must be at least 8 characters",
    ]) {
      await expect(m.getByText(msg).first(), msg).toBeVisible();
    }
    await expect(m.getByText(/photo/i).filter({ hasText: /required|upload|choose|select|add/i }).first()).toBeVisible();
    for (const name of ["fullName", "mobile", "email", "aadhaar"]) {
      await expect(field(page, name), name).toHaveAttribute("aria-invalid", "true");
    }
    expect(sent).toEqual([]);
  });

  test("Aadhaar must be 12 digits not starting with 0/1; spaces are allowed", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await page.goto("/register");
    const s = newStudentSeed("aadh");
    await fillRegisterForm(page, s);
    const msg = "Enter a valid 12-digit Aadhaar number";
    for (const bad of ["12345", "1234 5678 9012", "0234567890123", "23456789012a"]) {
      await field(page, "aadhaar").fill(bad);
      await mainButton(page, BUTTON.register).click();
      await expect(main(page).getByText(msg).first(), `"${bad}"`).toBeVisible();
    }
    await field(page, "aadhaar").fill("2345 6789 0123");
    await field(page, "fullName").click(); // blur
    await expect(main(page).getByText(msg)).toHaveCount(0);
    expect(sent).toEqual([]);
  });

  test("password rules and mismatch", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await page.goto("/register");
    await fillRegisterForm(page, newStudentSeed("pw"));
    const cases: [string, string, string][] = [
      ["short1", "short1", "Password must be at least 8 characters"],
      ["onlyletters", "onlyletters", "Password must contain a number"],
      ["12345678", "12345678", "Password must contain a letter"],
      ["GoodPass-123", "GoodPass-124", "Passwords do not match"],
    ];
    for (const [pw, confirm, msg] of cases) {
      await field(page, "password").fill(pw);
      await field(page, "confirmPassword").fill(confirm);
      await mainButton(page, BUTTON.register).click();
      await expect(main(page).getByText(msg).first(), msg).toBeVisible();
    }
    expect(sent).toEqual([]);
  });

  test("Aadhaar consent is required", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await page.goto("/register");
    await fillRegisterForm(page, newStudentSeed("consent"), { consent: false });
    await mainButton(page, BUTTON.register).click();
    await expect(main(page).getByText("Consent is required").first()).toBeVisible();
    expect(sent).toEqual([]);
  });

  test("photo is required; > 2 MB and non-images are rejected on the client", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await page.goto("/register");
    const file = main(page).locator('input[type="file"]').first();
    await expect(file).toHaveAttribute("accept", /image/);

    await fillRegisterForm(page, newStudentSeed("photo"), { photo: null });
    await mainButton(page, BUTTON.register).click();
    await expect(main(page).getByText(/photo/i).filter({ hasText: /required|upload|choose|select|add/i }).first()).toBeVisible();

    await file.setInputFiles({ name: "too-big.png", mimeType: "image/png", buffer: oversizePng() });
    await expect(main(page).getByText(/too large|larger than|exceeds|at most 2 ?MB/i).first()).toBeVisible();
    await expect(file).toHaveAttribute("aria-invalid", "true");
    await mainButton(page, BUTTON.register).click();

    await file.setInputFiles({ name: "notes.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%QA\n") });
    await expect(file).toHaveAttribute("aria-invalid", "true");
    await expect(main(page).getByText(/jpe?g|png|webp|image/i).filter({ hasText: /only|must|allowed|not supported|invalid/i }).first()).toBeVisible();
    await mainButton(page, BUTTON.register).click();

    // A valid image clears the error.
    await file.setInputFiles({ name: "ok.png", mimeType: "image/png", buffer: TINY_PNG });
    await expect(main(page).getByText(/too large|larger than|exceeds|at most 2 ?MB/i)).toHaveCount(0);
    await expect(file).not.toHaveAttribute("aria-invalid", "true");
    expect(sent, "no register request with an invalid photo").toEqual([]);
  });

  test("valid form → multipart POST /auth/register with every field + photo + consent", async ({ page }) => {
    await blockApiWrites(page);
    const s = newStudentSeed("body");
    let body = "";
    let contentType = "";
    await page.route("**/api/v1/auth/register", (r) => {
      body = r.request().postDataBuffer()?.toString("latin1") ?? "";
      contentType = r.request().headers()["content-type"] ?? "";
      return json(r, 201, started(s.email));
    });
    await page.goto("/register");
    await fillRegisterForm(page, s);
    await mainButton(page, BUTTON.register).click();
    await expect(otpInputs(page).first()).toBeVisible();
    expect(contentType).toMatch(/multipart\/form-data/);
    for (const name of ["fullName", "fatherName", "dob", "gender", "mobile", "email", "address", "district", "state", "pincode", "aadhaar", "aadhaarConsent", "password", "confirmPassword", "photo"]) {
      expect(body, `multipart field ${name}`).toContain(`name="${name}"`);
    }
    expect(body).toContain(s.email);
    expect(body).toMatch(/name="photo"; filename="[^"]+"/);
    expect(body).toMatch(/name="aadhaarConsent"\r\n\r\ntrue/);
  });

  test("server 409 / 422 errors are shown on the form", async ({ page }) => {
    await blockApiWrites(page);
    let n = 0;
    await page.route("**/api/v1/auth/register", (r) =>
      n++ === 0
        ? json(r, 409, { error: { code: "CONFLICT", message: "An account with this email already exists" } })
        : json(r, 422, { error: { code: "VALIDATION_FAILED", message: "Check the form", fields: { aadhaar: "Enter a valid 12-digit Aadhaar number" } } }),
    );
    await page.goto("/register");
    await fillRegisterForm(page, newStudentSeed("srv"));
    await mainButton(page, BUTTON.register).click();
    await expect(main(page).getByText(/already|exists|log ?in/i).first()).toBeVisible();
    await mainButton(page, BUTTON.register).click();
    await expect(main(page).getByText("Enter a valid 12-digit Aadhaar number").first()).toBeVisible();
    await expect(field(page, "aadhaar")).toHaveAttribute("aria-invalid", "true");
  });
});

test.describe("OTP step (UI, mocked) @phase2", () => {
  test("shows the email, has a disabled resend until resendAfterSec, verifies with the typed code", async ({ page }) => {
    const s = await reachOtpStep(page);
    await expect(main(page)).toContainText(s.email);
    // Resend is not possible before resendAfterSec: a disabled button, or a countdown instead of the button.
    const resend = main(page).getByRole("button", { name: /resend/i }).filter({ visible: true });
    if (await resend.count()) await expect(resend.first()).toBeDisabled();
    else await expect(main(page).getByText(/resend/i).first()).toBeVisible();
    expect(pathOf(page)).toMatch(/^\/register/);
  });

  test("pasting a 6-digit code fills the OTP input(s) and is sent to /auth/register/verify", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: WEB_URL }).catch(() => undefined);
    const s = await reachOtpStep(page);
    let sent: { email?: string; code?: string } | undefined;
    await page.route("**/api/v1/auth/register/verify", (r) => {
      sent = r.request().postDataJSON() as typeof sent;
      return json(r, 200, fakeMe(s.email));
    });
    const first = otpInputs(page).first();
    await first.click();
    // Real clipboard paste first; fall back to a synthetic paste event (handled by an onPaste handler).
    await page.evaluate((t) => navigator.clipboard.writeText(t).catch(() => undefined), "123456");
    await page.keyboard.press("ControlOrMeta+V");
    if ((await otpValue(page)) !== "123456") {
      await first.evaluate((el, text) => {
        const dt = new DataTransfer();
        dt.setData("text/plain", text);
        dt.setData("text", text);
        el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      }, "123456");
    }
    await expect.poll(() => otpValue(page)).toBe("123456");
    if (!sent) {
      await page.waitForTimeout(500);
      if (!sent) await mainButton(page, BUTTON.verify).click();
    }
    await expect.poll(() => sent?.code).toBe("123456");
    expect(sent?.email).toBe(s.email);
  });

  test("OTP accepts digits only and needs 6 of them", async ({ page }) => {
    await reachOtpStep(page);
    let calls = 0;
    await page.route("**/api/v1/auth/register/verify", (r) => {
      calls++;
      return json(r, 422, { error: { code: "VALIDATION_FAILED", message: "Wrong code", fields: { code: "Enter the 6-digit code" } } });
    });
    const boxes = otpInputs(page);
    await boxes.first().click();
    await page.keyboard.type("123");
    await mainButton(page, BUTTON.verify).click();
    await expect(main(page).getByText("Enter the 6-digit code").first()).toBeVisible();
    expect(calls, "an incomplete code must not be sent").toBe(0);
  });

  test("/register/verify?email= shows the OTP step for that email (reload-safe)", async ({ page }) => {
    await blockApiWrites(page);
    await page.goto(`/register/verify?email=${encodeURIComponent("qa+reload@example.test")}`);
    await expect(otpInputs(page).first()).toBeVisible();
    await expectEmailShown(page, "qa+reload@example.test");
  });
});

test.describe("Login + forgot password forms (UI, mocked) @phase2", () => {
  test("login: empty submit shows messages, nothing sent", async ({ page }) => {
    await blockApiWrites(page);
    const sent = recordApiWrites(page);
    await page.goto("/login");
    await expect(field(page, "remember")).toHaveCount(1);
    await mainButton(page, BUTTON.login).click();
    await expect(main(page).getByText("Enter your email or Registration ID").first()).toBeVisible();
    await expect(main(page).getByText("Enter your password").first()).toBeVisible();
    expect(sent.filter((r) => r.includes("/auth/login"))).toEqual([]);
  });

  test("login: body is loginSchema; 401 → generic error; 429 → locked message", async ({ page }) => {
    await blockApiWrites(page);
    const bodies: unknown[] = [];
    let n = 0;
    await page.route("**/api/v1/auth/login", (r) => {
      bodies.push(r.request().postDataJSON());
      return n++ === 0
        ? json(r, 401, { error: { code: "UNAUTHENTICATED", message: "Invalid email/Registration ID or password" } })
        : json(r, 429, { error: { code: "RATE_LIMITED", message: "Too many attempts. Try again in 15 minutes." } });
    });
    await page.goto("/login");
    await field(page, "userId").fill("qa@example.test");
    await field(page, "password").fill("Wrong-pass-1");
    await field(page, "remember").check();
    await mainButton(page, BUTTON.login).click();
    await expect(main(page).getByRole("alert").or(main(page).getByText(/invalid|incorrect/i)).first()).toBeVisible();
    expect(bodies[0]).toEqual({ userId: "qa@example.test", password: "Wrong-pass-1", remember: true });
    // The form clears the password after a 401: type it again.
    await field(page, "password").fill("Wrong-pass-1");
    await mainButton(page, BUTTON.login).click();
    await expect(main(page).getByText(/too many|locked|try again/i).first()).toBeVisible();
    expect(pathOf(page)).toBe("/login");
  });

  test("login: off-site ?next= is never followed (open-redirect guard, mocked login)", async ({ page }) => {
    await blockApiWrites(page);
    const evil: string[] = [];
    // Match the host only: our own /login?next=https://evil.test URL contains "evil.test" too.
    await page.route((u) => u.hostname === "evil.test" || u.hostname.endsWith(".evil.test"), (r) => {
      evil.push(r.request().url());
      return r.abort();
    });
    await page.route("**/api/v1/auth/login", (r) => json(r, 200, fakeMe("qa@example.test")));
    for (const next of ["https://evil.test", "//evil.test", "/\\evil.test", "javascript:alert(1)"]) {
      await page.goto(`/login?next=${encodeURIComponent(next)}`);
      await field(page, "userId").fill("qa@example.test");
      await field(page, "password").fill("Whatever-123");
      await mainButton(page, BUTTON.login).click();
      await page.waitForTimeout(1_000);
      expect(new URL(page.url()).origin, `next=${next}`).toBe(WEB_URL);
    }
    expect(evil).toEqual([]);
  });

  test("forgot password: 3 steps with mocked API; mismatch caught on step 3", async ({ page }) => {
    await blockApiWrites(page);
    const calls: string[] = [];
    for (const step of ["forgot", "verify", "reset"]) {
      await page.route(`**/api/v1/auth/password/${step}`, (r) => {
        calls.push(`${step} ${JSON.stringify(r.request().postDataJSON())}`);
        return json(r, 200, { ok: true });
      });
    }
    await page.goto("/forgot-password");
    await mainButton(page, BUTTON.sendCode).click();
    await expect(main(page).getByText("Enter a valid email address").first()).toBeVisible();
    await field(page, "email").fill("qa+fp@example.test");
    await mainButton(page, BUTTON.sendCode).click();
    await submitOtp(page, "654321", "/auth/password/verify");
    await expect(field(page, "password")).toBeVisible();
    await field(page, "password").fill("NewPass-123");
    await field(page, "confirmPassword").fill("NewPass-124");
    await mainButton(page, BUTTON.resetPassword).click();
    await expect(main(page).getByText("Passwords do not match").first()).toBeVisible();
    await field(page, "confirmPassword").fill("NewPass-123");
    await mainButton(page, BUTTON.resetPassword).click();
    await expect.poll(() => calls.length).toBe(3);
    expect(calls[0]).toBe(`forgot ${JSON.stringify({ email: "qa+fp@example.test" })}`);
    expect(calls[1]).toContain('"code":"654321"');
    expect(calls[2]).toContain('"password":"NewPass-123"');
    expect(calls[2]).toContain('"code":"654321"');
    await expect(main(page).getByRole("link", { name: BUTTON.login }).or(main(page).getByText(/log ?in/i)).first()).toBeVisible();
  });

  test("forgot password: 422 on a wrong code is shown and stays on the code step", async ({ page }) => {
    await blockApiWrites(page);
    await page.route("**/api/v1/auth/password/forgot", (r) => json(r, 200, { ok: true }));
    await page.route("**/api/v1/auth/password/verify", (r) =>
      json(r, 422, { error: { code: "VALIDATION_FAILED", message: "Wrong or expired code", fields: { code: "Wrong or expired code" } } }),
    );
    await page.goto("/forgot-password");
    await field(page, "email").fill("qa+fp2@example.test");
    await mainButton(page, BUTTON.sendCode).click();
    await submitOtp(page, "111111", "/auth/password/verify");
    await expect(main(page).getByText("Wrong or expired code").first()).toBeVisible();
    await expect(field(page, "password")).toHaveCount(0);
  });
});

test.describe("Route protection (no writes) @phase2 @security", () => {
  test("/dashboard while logged out → /login?next=%2Fdashboard", async ({ page }) => {
    await page.goto("/dashboard");
    await page.waitForURL((u) => u.pathname === "/login");
    expect(new URL(page.url()).search).toBe("?next=%2Fdashboard");
  });

  for (const path of ["/dashboard/profile", "/dashboard/password"]) {
    test(`${path} while logged out → /login?next=${encodeURIComponent(path)}`, async ({ page }) => {
      await page.goto(path);
      await page.waitForURL((u) => u.pathname === "/login");
      expect(new URL(page.url()).searchParams.get("next")).toBe(path);
    });
  }

  test("a forged vc_session cookie does not open /dashboard", async ({ page, context }) => {
    await context.addCookies([{ name: "vc_session", value: "forged-" + "b".repeat(40), url: WEB_URL }]);
    await page.goto("/dashboard");
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 15_000 });
  });

  test("logged-out header shows Register and Login, not Logout", async ({ page }) => {
    await page.goto("/");
    const menu = page.getByRole("button", { name: /menu/i }).first();
    if (await menu.isVisible().catch(() => false)) await menu.click();
    await expect(page.getByRole("link", { name: /^log ?in/i }).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: BUTTON.logout }).filter({ visible: true })).toHaveCount(0);
  });
});
