import { expect, test, type APIRequestContext, type APIResponse, type PlaywrightWorkerArgs } from "@playwright/test";
import {
  CSRF_HEADER,
  LOGIN_RULES,
  OTP_RULES,
  REG_NO_PATTERN,
  SESSION_COOKIE,
  type ApiError,
  type DashboardDto,
  type HealthDto,
  type MeDto,
  type PhotoDto,
  type ProfileDto,
  type RegisterStartedDto,
} from "@vc/shared";
import { ALLOW_WRITES, API_URL, WRITES_SKIP_REASON, api } from "../support/env";
import { FAKE_EXE, FAKE_HTML, TINY_PNG, oversizePng } from "../support/phase1";
import {
  API_HOST,
  AuthClient,
  PNG_PHOTO,
  cookieAttrs,
  cookieValueOf,
  createStudent,
  mailCount,
  maskedAadhaar,
  newPassword,
  newStudentSeed,
  registerMultipart,
  setCookieFor,
  uniqueEmail,
  waitForCode,
  wrongCode,
} from "../support/phase2";

type Playwright = PlaywrightWorkerArgs["playwright"];

/**
 * Phase 2 accounts API: contract + security (PROJECT_PLAN §2.4, §3.3; TEST_PLAN §5 S3, S6, S7, S9, S10).
 * Desktop project only (*.api.spec.ts). Reads run anywhere; every describe that POSTs is gated by ALLOW_WRITES=1
 * (and the write guard requires a local DB, in-memory uploads and the outbox mail driver).
 * Every test creates its own throwaway account(s) with a unique qa+…@example.test address, so lockouts and
 * one-time-code limits never affect another test.
 */

const expectError = async (res: APIResponse, status: number, code?: string): Promise<ApiError> => {
  const text = await res.text();
  expect(res.status(), text).toBe(status);
  const body = JSON.parse(text) as ApiError;
  if (code) expect(body.error.code).toBe(code);
  expect(typeof body.error.message).toBe("string");
  expect(text).not.toMatch(/at \w+ \(|node_modules|\.ts:\d+/); // no stack traces
  return body;
};

/** Asserts the 12 Aadhaar digits never appear in a response body (also with spaces/dashes stripped). */
const expectNoFullAadhaar = (body: string, aadhaar: string, where: string) => {
  expect(body.includes(aadhaar), `${where}: full Aadhaar in response`).toBe(false);
  expect(body.replace(/[\s-]/g, "").includes(aadhaar), `${where}: full Aadhaar (spaced) in response`).toBe(false);
};

/** A brand-new request context with an empty cookie jar (optionally pre-seeded with a vc_session value). */
const freshContext = (playwright: Playwright, session?: string): Promise<APIRequestContext> =>
  playwright.request.newContext({
    storageState: session
      ? {
          cookies: [
            { name: SESSION_COOKIE, value: session, domain: API_HOST, path: "/", expires: -1, httpOnly: true, secure: false, sameSite: "Lax" },
          ],
          origins: [],
        }
      : undefined,
  });

/** GET /auth/me with ONLY the given session cookie (no jar). */
const meWithToken = async (playwright: Playwright, token: string): Promise<number> => {
  const ctx = await playwright.request.newContext();
  try {
    return (await ctx.get(api("/auth/me"), { headers: { cookie: `${SESSION_COOKIE}=${token}` } })).status();
  } finally {
    await ctx.dispose();
  }
};

/* ============================================================== reads (safe anywhere) */

test.describe("Accounts API: reads @phase2 @api", () => {
  test("GET /health reports mailLocal; /dev/outbox exists only with the outbox mail driver", async ({ request }) => {
    const health = (await (await request.get(api("/health"))).json()) as HealthDto;
    expect(typeof health.mailLocal, "HealthDto.mailLocal must be a boolean in Phase 2").toBe("boolean");
    const res = await request.get(api(`/dev/outbox?to=${encodeURIComponent("nobody@example.test")}`));
    if (health.mailLocal) {
      expect(res.status()).toBe(200);
      expect(Array.isArray(await res.json())).toBe(true);
    } else {
      // A real mail driver (production) must not expose the dev outbox.
      expect(res.status()).toBe(404);
    }
  });

  for (const path of ["/auth/me", "/me/profile", "/me/dashboard"]) {
    test(`GET ${path} without a session → 401 UNAUTHENTICATED`, async ({ playwright }) => {
      const ctx = await freshContext(playwright);
      await expectError(await ctx.get(api(path)), 401, "UNAUTHENTICATED");
      await ctx.dispose();
    });
  }

  test("forged vc_session cookie → 401 on /auth/me and /me/profile", async ({ playwright }) => {
    const ctx = await freshContext(playwright, "forged-" + "a".repeat(40));
    await expectError(await ctx.get(api("/auth/me")), 401, "UNAUTHENTICATED");
    await expectError(await ctx.get(api("/me/profile")), 401, "UNAUTHENTICATED");
    await ctx.dispose();
  });
});

/* ============================================================== writes */

test.describe("Accounts API: register + OTP @phase2 @api @security", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("register → 201 RegisterStartedDto; code in outbox; verify → MeDto + session; me/profile/dashboard mask Aadhaar", async ({ request }) => {
    const client = new AuthClient(request);
    const s = newStudentSeed("reg");
    const reg = await client.register(s);
    const regText = await reg.text();
    expect(reg.status(), regText).toBe(201);
    const started = JSON.parse(regText) as RegisterStartedDto;
    expect(started.email).toBe(s.email);
    expect(started.expiresInSec).toBe(OTP_RULES.expiresMinutes * 60);
    expect(started.resendAfterSec).toBe(OTP_RULES.resendAfterSeconds);
    expectNoFullAadhaar(regText, s.aadhaar, "register");
    expect(regText).not.toContain(s.password);
    // Not logged in yet.
    expect((await client.me()).status()).toBe(401);

    const code = await waitForCode(request, s.email);
    expect(code).toMatch(new RegExp(`^\\d{${OTP_RULES.digits}}$`));

    const ver = await client.verify(s.email, code);
    const verText = await ver.text();
    expect(ver.status(), verText).toBe(200);
    const me = JSON.parse(verText) as MeDto;
    expect(me.email).toBe(s.email);
    expect(me.role).toBe("STUDENT");
    expect(me.regNo).toMatch(REG_NO_PATTERN);
    expect(me.regNo!.slice(3, 5), "Reg No carries the 2-digit year").toBe(String(new Date().getFullYear()).slice(2));
    expect(me.fullName).toBe(s.fullName);
    expect(setCookieFor(ver, SESSION_COOKIE), "verify must set the session cookie").toBeTruthy();
    expectNoFullAadhaar(verText, s.aadhaar, "verify");
    expect(verText).not.toMatch(/password|hash|otp/i);

    const meRes = await client.me();
    expect(meRes.status()).toBe(200);
    expect(((await meRes.json()) as MeDto).regNo).toBe(me.regNo);

    const prof = await client.profile();
    const profText = await prof.text();
    expect(prof.status(), profText).toBe(200);
    const profile = JSON.parse(profText) as ProfileDto;
    expect(profile.aadhaarMasked).toBe(maskedAadhaar(s.aadhaar));
    expect(profile).toMatchObject({
      regNo: me.regNo,
      email: s.email,
      fullName: s.fullName,
      fatherName: s.fatherName,
      dob: s.dob,
      gender: s.gender,
      mobile: s.mobile,
      district: s.district,
      state: s.state,
      pincode: s.pincode,
    });
    expect(Number.isNaN(Date.parse(profile.createdAt))).toBe(false);
    expectNoFullAadhaar(profText, s.aadhaar, "GET /me/profile");
    expect(profText).not.toMatch(/"password|hash"/i);

    const dash = await client.dashboard();
    const dashText = await dash.text();
    expect(dash.status(), dashText).toBe(200);
    const d = JSON.parse(dashText) as DashboardDto;
    for (const k of ["totalCourses", "activeCourses", "completedCourses", "certificates"] as const) {
      expect(typeof d.counts[k], `counts.${k}`).toBe("number");
    }
    expect(d.profile).toMatchObject({ regNo: me.regNo, fullName: s.fullName, email: s.email, mobile: s.mobile, aadhaarMasked: maskedAadhaar(s.aadhaar) });
    expectNoFullAadhaar(dashText, s.aadhaar, "GET /me/dashboard");
  });

  test("resend before resendAfterSec → 429 RATE_LIMITED, no new email", async ({ request }) => {
    const client = new AuthClient(request);
    const s = newStudentSeed("resend");
    expect((await client.register(s)).status()).toBe(201);
    await waitForCode(request, s.email);
    await expectError(await client.resend(s.email), 429, "RATE_LIMITED");
    expect(await mailCount(request, s.email)).toBe(1);
  });

  test(`wrong OTP ×${OTP_RULES.maxAttempts} kills the code: the right code is then refused`, async ({ request }) => {
    const client = new AuthClient(request);
    const s = newStudentSeed("otp5");
    expect((await client.register(s)).status()).toBe(201);
    const code = await waitForCode(request, s.email);
    for (let i = 0; i < OTP_RULES.maxAttempts; i++) {
      const res = await client.verify(s.email, wrongCode(code));
      expect(res.status(), `wrong code #${i + 1}`).toBeGreaterThanOrEqual(400);
      expect(res.status(), `wrong code #${i + 1}`).toBeLessThan(500);
      expect(setCookieFor(res, SESSION_COOKIE) ?? "", "no session on a wrong code").not.toMatch(new RegExp(`^${SESSION_COOKIE}=[^;]+`));
    }
    const late = await client.verify(s.email, code);
    expect(late.status(), "the correct code must be dead after max attempts").toBeGreaterThanOrEqual(400);
    expect(late.status()).toBeLessThan(500);
    expect((await client.me()).status()).toBe(401);
    // And the account is not usable.
    expect((await client.login(s.email, s.password)).status()).toBe(401);
  });

  test("verify with a malformed code → 422 fields.code", async ({ request }) => {
    const client = new AuthClient(request);
    const s = newStudentSeed("otpbad");
    expect((await client.register(s)).status()).toBe(201);
    for (const code of ["12345", "abcdef", "1234567"]) {
      const body = await expectError(await client.verify(s.email, code), 422, "VALIDATION_FAILED");
      expect(body.error.fields?.code, `code "${code}"`).toBeTruthy();
    }
  });

  test("register validation → 422 with fields (Aadhaar, consent, passwords, PIN, mobile, email)", async ({ request }) => {
    const client = new AuthClient(request);
    const cases: [string, Record<string, string>, string[], string][] = [
      ["bad Aadhaar (11 digits)", { aadhaar: "23456789012" }, [], "aadhaar"],
      ["Aadhaar starting with 1", { aadhaar: "123456789012" }, [], "aadhaar"],
      ["consent false", { aadhaarConsent: "false" }, [], "aadhaarConsent"],
      ["consent missing", {}, ["aadhaarConsent"], "aadhaarConsent"],
      ["password mismatch", { confirmPassword: "Different-123" }, [], "confirmPassword"],
      ["weak password", { password: "short1", confirmPassword: "short1" }, [], "password"],
      ["password without digit", { password: "onlyletters", confirmPassword: "onlyletters" }, [], "password"],
      ["bad PIN", { pincode: "012345" }, [], "pincode"],
      ["bad mobile", { mobile: "5123456789" }, [], "mobile"],
      ["bad email", { email: "not-an-email" }, [], "email"],
      ["missing full name", {}, ["fullName"], "fullName"],
    ];
    for (const [label, override, omit, field] of cases) {
      const s = newStudentSeed("v422");
      const res = await client.write("POST", "/auth/register", {
        multipart: registerMultipart(s, { override, omit }),
      });
      const body = await expectError(res, 422, "VALIDATION_FAILED");
      expect(body.error.fields?.[field], `${label}: fields.${field} (got ${JSON.stringify(body.error.fields)})`).toBeTruthy();
      expect(await mailCount(request, s.email), `${label}: no email sent`).toBe(0);
    }
  });

  test("register without a photo → 422 (photo is required)", async ({ request }) => {
    const client = new AuthClient(request);
    const s = newStudentSeed("nophoto");
    const res = await client.register(s, { photo: null });
    await expectError(res, 422, "VALIDATION_FAILED");
    expect(await mailCount(request, s.email)).toBe(0);
  });

  test("register upload abuse: > 2 MB → 413; .exe / HTML renamed as images → 415", async ({ request }) => {
    const client = new AuthClient(request);
    const cases: [string, { name: string; mimeType: string; buffer: Buffer }, number, string][] = [
      ["oversize", { name: "big.png", mimeType: "image/png", buffer: oversizePng() }, 413, "PAYLOAD_TOO_LARGE"],
      ["exe as png", { name: "photo.png", mimeType: "image/png", buffer: FAKE_EXE }, 415, "UNSUPPORTED_MEDIA"],
      ["html as jpg", { name: "photo.jpg", mimeType: "image/jpeg", buffer: FAKE_HTML }, 415, "UNSUPPORTED_MEDIA"],
      ["svg", { name: "photo.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>') }, 415, "UNSUPPORTED_MEDIA"],
    ];
    for (const [label, photo, status, code] of cases) {
      const s = newStudentSeed("upl");
      const res = await client.register(s, { photo });
      expect(res.status(), `${label}: ${await res.text()}`).toBe(status);
      await expectError(res, status, code);
      expect(await mailCount(request, s.email), `${label}: no email sent`).toBe(0);
    }
  });

  test("register with the email of a verified account → 409 CONFLICT", async ({ request, playwright }) => {
    const owner = await createStudent(new AuthClient(request), request, newStudentSeed("dup"));
    const ctx = await freshContext(playwright);
    const other = newStudentSeed("dup2");
    await expectError(await new AuthClient(ctx).register({ ...other, email: owner.email }), 409, "CONFLICT");
    await ctx.dispose();
  });

  test("CSRF: register / resend / verify without the CSRF header → 403 CSRF_FAILED", async ({ request }) => {
    const client = new AuthClient(request);
    await client.csrfHeaders(); // the vc_csrf cookie IS present; only the header is missing
    const s = newStudentSeed("csrf");
    await expectError(await client.write("POST", "/auth/register", { multipart: registerMultipart(s), csrf: false }), 403, "CSRF_FAILED");
    await expectError(await client.write("POST", "/auth/register/resend", { data: { email: s.email }, csrf: false }), 403, "CSRF_FAILED");
    await expectError(await client.write("POST", "/auth/register/verify", { data: { email: s.email, code: "123456" }, csrf: false }), 403, "CSRF_FAILED");
    // Wrong token in the header.
    await expectError(
      await client.write("POST", "/auth/register", { multipart: registerMultipart(s), csrf: false, headers: { [CSRF_HEADER]: "wrong-token" } }),
      403,
      "CSRF_FAILED",
    );
    expect(await mailCount(request, s.email)).toBe(0);
  });
});

test.describe("Accounts API: login + sessions @phase2 @api @security", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("login by email and by Reg No → 200 MeDto; session cookie HttpOnly, SameSite=Lax, Path=/", async ({ request, playwright }) => {
    const st = await createStudent(new AuthClient(request), request, newStudentSeed("login"));
    for (const userId of [st.email, st.regNo, st.email.toUpperCase(), ` ${st.regNo} `]) {
      const ctx = await freshContext(playwright);
      const res = await new AuthClient(ctx).login(userId, st.password);
      const text = await res.text();
      expect(res.status(), `login as "${userId}": ${text}`).toBe(200);
      const me = JSON.parse(text) as MeDto;
      expect(me.regNo).toBe(st.regNo);
      expect(me.email).toBe(st.email);
      expectNoFullAadhaar(text, st.aadhaar, "login");
      const line = setCookieFor(res, SESSION_COOKIE);
      expect(line, "login must set vc_session").toBeTruthy();
      const attrs = cookieAttrs(line!);
      expect("httponly" in attrs, `HttpOnly missing: ${line}`).toBe(true);
      expect(attrs.samesite?.toLowerCase(), `SameSite: ${line}`).toBe("lax");
      expect(attrs.path, `Path: ${line}`).toBe("/");
      // Secure is required in production (https) but not expected on http://localhost.
      if (API_URL.startsWith("https://")) expect("secure" in attrs, `Secure missing: ${line}`).toBe(true);
      expect((await new AuthClient(ctx).me()).status()).toBe(200);
      await ctx.dispose();
    }
  });

  test("Remember me: persistent cookie with remember=true, session cookie without", async ({ request, playwright }) => {
    const st = await createStudent(new AuthClient(request), request, newStudentSeed("remember"));
    const persistentFor = async (remember: boolean) => {
      const ctx = await freshContext(playwright);
      const res = await new AuthClient(ctx).login(st.email, st.password, remember);
      expect(res.status()).toBe(200);
      const attrs = cookieAttrs(setCookieFor(res, SESSION_COOKIE)!);
      await ctx.dispose();
      if (attrs["max-age"]) return Number(attrs["max-age"]);
      if (attrs.expires) return (Date.parse(attrs.expires) - Date.now()) / 1000;
      return null;
    };
    expect(await persistentFor(false), "remember=false must be a session cookie (no Expires/Max-Age)").toBeNull();
    const ttl = await persistentFor(true);
    expect(ttl, "remember=true must set Expires/Max-Age").not.toBeNull();
    expect(ttl!).toBeGreaterThan(24 * 3600);
  });

  test("no user enumeration: unknown user / wrong password / unverified → identical 401", async ({ request, playwright }) => {
    const st = await createStudent(new AuthClient(request), request, newStudentSeed("enum"));
    const unverified = newStudentSeed("unver");
    expect((await new AuthClient(request).register(unverified)).status()).toBe(201);

    const attempts: [string, string, string][] = [
      ["unknown email", uniqueEmail("nobody"), "Whatever-123"],
      ["unknown Reg No", "VCS26-999999", "Whatever-123"],
      ["wrong password", st.email, "Wrong-pass-123"],
      ["unverified account (right password)", unverified.email, unverified.password],
    ];
    const bodies: string[] = [];
    for (const [label, userId, password] of attempts) {
      const ctx = await freshContext(playwright);
      const res = await new AuthClient(ctx).login(userId, password);
      const body = await expectError(res, 401, "UNAUTHENTICATED");
      expect(setCookieFor(res, SESSION_COOKIE) ?? "", label).not.toMatch(new RegExp(`^${SESSION_COOKIE}=[^;]+`));
      bodies.push(JSON.stringify(body));
      await ctx.dispose();
    }
    expect(new Set(bodies).size, `401 bodies differ:\n${bodies.join("\n")}`).toBe(1);
  });

  test("SQL-injection-looking userId → 401/422, never 500", async ({ playwright }) => {
    const ctx = await freshContext(playwright);
    for (const userId of ["' OR 1=1--", '"; DROP TABLE users; --', "admin'--"]) {
      const res = await new AuthClient(ctx).login(userId, "x' OR '1'='1");
      expect([401, 422], `${userId}: ${res.status()}`).toContain(res.status());
    }
    await ctx.dispose();
  });

  test(`lockout: ${LOGIN_RULES.maxFailedLogins} wrong passwords → 429 even with the right password`, async ({ request, playwright }) => {
    // Dedicated throwaway account. The lock is per ACCOUNT (LOGIN_RULES), so RATE_LIMIT_MULTIPLIER (per-IP limits)
    // must not change it; see TEST_PLAN §13.
    const st = await createStudent(new AuthClient(request), request, newStudentSeed("lock"));
    const ctx = await freshContext(playwright);
    const c = new AuthClient(ctx);
    for (let i = 1; i <= LOGIN_RULES.maxFailedLogins; i++) {
      await expectError(await c.login(st.email, `Wrong-pass-${i}`), 401, "UNAUTHENTICATED");
    }
    const locked = await c.login(st.email, st.password);
    await expectError(locked, 429, "RATE_LIMITED");
    expect(setCookieFor(locked, SESSION_COOKIE) ?? "").not.toMatch(new RegExp(`^${SESSION_COOKIE}=[^;]+`));
    // Locked by Reg No too (same account), and from another client.
    const ctx2 = await freshContext(playwright);
    await expectError(await new AuthClient(ctx2).login(st.regNo, st.password), 429, "RATE_LIMITED");
    await ctx.dispose();
    await ctx2.dispose();
  });

  test("logout invalidates the session server-side: replaying the old cookie → 401", async ({ request, playwright }) => {
    const client = new AuthClient(request);
    await createStudent(client, request, newStudentSeed("logout"));
    const token = await client.sessionToken();
    expect(token).toBeTruthy();
    expect(await meWithToken(playwright, token!)).toBe(200);
    const out = await client.logout();
    expect(out.status()).toBe(200);
    expect(await out.json()).toEqual({ ok: true });
    // The cookie is cleared in the response…
    const cleared = setCookieFor(out, SESSION_COOKIE);
    expect(cleared, "logout must clear vc_session").toBeTruthy();
    const attrs = cookieAttrs(cleared!);
    const clearedOk = cookieValueOf(cleared!) === "" || attrs["max-age"] === "0" || (attrs.expires && Date.parse(attrs.expires) < Date.now());
    expect(clearedOk, cleared).toBeTruthy();
    // …and dead on the server.
    expect(await meWithToken(playwright, token!)).toBe(401);
    expect((await client.me()).status()).toBe(401);
  });

  test("session fixation: a vc_session set before login is not reused; login always issues a new token", async ({ request, playwright }) => {
    const st = await createStudent(new AuthClient(request), request, newStudentSeed("fix"));
    const planted = "attacker-chosen-" + Math.random().toString(36).slice(2) + "x".repeat(24);
    const ctx = await freshContext(playwright, planted);
    const c = new AuthClient(ctx);
    const res = await c.login(st.email, st.password);
    expect(res.status()).toBe(200);
    const issued = cookieValueOf(setCookieFor(res, SESSION_COOKIE)!);
    expect(issued).not.toBe(planted);
    expect(await meWithToken(playwright, planted)).toBe(401);
    expect(await meWithToken(playwright, issued)).toBe(200);
    // Logging in again from an authenticated context rotates the token too.
    const again = await c.login(st.email, st.password);
    expect(again.status()).toBe(200);
    const rotated = cookieValueOf(setCookieFor(again, SESSION_COOKIE)!);
    expect(rotated).not.toBe(issued);
    await ctx.dispose();
  });

  test("/me/* writes without a session → 401 (CSRF token present)", async ({ playwright }) => {
    const ctx = await freshContext(playwright);
    const c = new AuthClient(ctx);
    await expectError(await c.patchProfile({ fullName: "Nobody" }), 401, "UNAUTHENTICATED");
    await expectError(await c.photo(PNG_PHOTO), 401, "UNAUTHENTICATED");
    await expectError(await c.changePassword("x", "NewPass-123"), 401, "UNAUTHENTICATED");
    await ctx.dispose();
  });

  test("CSRF: every authenticated POST/PATCH without the header → 403 CSRF_FAILED (and nothing changes)", async ({ request }) => {
    const c = new AuthClient(request);
    const st = await createStudent(c, request, newStudentSeed("csrf2"));
    const next = newPassword();
    const calls: [string, () => Promise<APIResponse>][] = [
      ["POST /auth/login", () => c.write("POST", "/auth/login", { data: { userId: st.email, password: st.password }, csrf: false })],
      ["PATCH /me/profile", () => c.write("PATCH", "/me/profile", { data: { district: "Hacked" }, csrf: false })],
      ["POST /me/photo", () => c.write("POST", "/me/photo", { multipart: { photo: PNG_PHOTO }, csrf: false })],
      ["POST /me/password", () => c.write("POST", "/me/password", { data: { current: st.password, next, confirm: next }, csrf: false })],
      ["POST /auth/password/forgot", () => c.write("POST", "/auth/password/forgot", { data: { email: st.email }, csrf: false })],
      ["POST /auth/password/verify", () => c.write("POST", "/auth/password/verify", { data: { email: st.email, code: "123456" }, csrf: false })],
      ["POST /auth/password/reset", () => c.write("POST", "/auth/password/reset", { data: { email: st.email, code: "123456", password: next, confirmPassword: next }, csrf: false })],
      ["POST /auth/logout", () => c.write("POST", "/auth/logout", { csrf: false })],
      ["PATCH /me/profile (wrong token)", () => c.write("PATCH", "/me/profile", { data: { district: "Hacked" }, csrf: false, headers: { [CSRF_HEADER]: "nope" } })],
    ];
    for (const [label, call] of calls) {
      const res = await call();
      expect(res.status(), `${label}: ${await res.text()}`).toBe(403);
      await expectError(res, 403, "CSRF_FAILED");
    }
    // Still logged in, nothing changed, no reset email sent.
    expect((await c.me()).status()).toBe(200);
    const profile = (await (await c.profile()).json()) as ProfileDto;
    expect(profile.district).toBe(st.district);
    expect(await mailCount(request, st.email)).toBe(1); // only the registration code
    expect((await new AuthClient(request).login(st.email, st.password)).status()).toBe(200);
  });
});

test.describe("Accounts API: forgot password @phase2 @api @security", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("forgot: unknown and known emails get the identical 200 {ok:true}", async ({ request, playwright }) => {
    const st = await createStudent(new AuthClient(request), request, newStudentSeed("fpenum"));
    const ctx = await freshContext(playwright);
    const c = new AuthClient(ctx);
    const unknown = await c.forgot(uniqueEmail("ghost"));
    const known = await c.forgot(st.email);
    expect(unknown.status()).toBe(200);
    expect(known.status()).toBe(200);
    expect(await unknown.json()).toEqual({ ok: true });
    expect(await known.json()).toEqual({ ok: true });
    await ctx.dispose();
  });

  test("register/resend: unknown email and verified email get the same response shape", async ({ request, playwright }) => {
    const st = await createStudent(new AuthClient(request), request, newStudentSeed("rsenum"));
    const ctx = await freshContext(playwright);
    const c = new AuthClient(ctx);
    const unknown = await c.resend(uniqueEmail("ghost"));
    const verified = await c.resend(st.email);
    expect(verified.status(), "status must not reveal that the email is registered").toBe(unknown.status());
    const keys = async (r: APIResponse) => Object.keys((await r.json()) as object).sort();
    expect(await keys(verified)).toEqual(await keys(unknown));
    await ctx.dispose();
  });

  test("full reset: code → verify → reset ends every session; old password 401, new 200; code is single-use", async ({ request, playwright }) => {
    const sessionA = new AuthClient(request);
    const st = await createStudent(sessionA, request, newStudentSeed("reset"));
    const tokenA = await sessionA.sessionToken();
    expect(await meWithToken(playwright, tokenA!)).toBe(200);

    const ctx = await freshContext(playwright);
    const c = new AuthClient(ctx);
    const before = await mailCount(request, st.email);
    expect((await c.forgot(st.email)).status()).toBe(200);
    const code = await waitForCode(request, st.email, before);

    // Wrong code → 422 fields.code; then the right one works.
    const wrong = await expectError(await c.verifyReset(st.email, wrongCode(code)), 422, "VALIDATION_FAILED");
    expect(wrong.error.fields?.code).toBeTruthy();
    const ok = await c.verifyReset(st.email, code);
    expect(ok.status(), await ok.text()).toBe(200);
    expect(await ok.json()).toEqual({ ok: true });

    // Mismatched confirmation is rejected and changes nothing.
    const mismatch = await expectError(await c.reset(st.email, code, newPassword(), "Something-else-1"), 422, "VALIDATION_FAILED");
    expect(mismatch.error.fields?.confirmPassword).toBeTruthy();

    const next = newPassword();
    const reset = await c.reset(st.email, code, next);
    expect(reset.status(), await reset.text()).toBe(200);
    expect(await reset.json()).toEqual({ ok: true });

    expect(await meWithToken(playwright, tokenA!), "reset must end the other sessions").toBe(401);
    await expectError(await c.login(st.email, st.password), 401, "UNAUTHENTICATED");
    expect((await c.login(st.email, next)).status()).toBe(200);

    // Single use: the same code cannot reset again.
    const reuse = await c.reset(st.email, code, newPassword());
    expect(reuse.status(), "reset code must be single-use").toBe(422);
    expect((await new AuthClient(request).login(st.email, next)).status(), "password unchanged by the reused code").toBe(200);
    await ctx.dispose();
  });

  test(`reset code dies after ${OTP_RULES.maxAttempts} wrong guesses`, async ({ request, playwright }) => {
    const st = await createStudent(new AuthClient(request), request, newStudentSeed("rst5"));
    const ctx = await freshContext(playwright);
    const c = new AuthClient(ctx);
    const before = await mailCount(request, st.email);
    expect((await c.forgot(st.email)).status()).toBe(200);
    const code = await waitForCode(request, st.email, before);
    for (let i = 0; i < OTP_RULES.maxAttempts; i++) {
      const r = await c.verifyReset(st.email, wrongCode(code));
      expect(r.status(), `wrong #${i + 1}`).toBeGreaterThanOrEqual(400);
      expect(r.status()).toBeLessThan(500);
    }
    const late = await c.verifyReset(st.email, code);
    expect(late.status(), "the correct code must be dead").toBeGreaterThanOrEqual(400);
    const next = newPassword();
    expect((await c.reset(st.email, code, next)).status()).toBeGreaterThanOrEqual(400);
    expect((await c.login(st.email, st.password)).status(), "old password still works").toBe(200);
    await ctx.dispose();
  });

  test.fixme("OTP expiry (10 min) for register and reset codes", async () => {
    // Needs a test clock or a back-dated code in the DB; covered by the API's unit/integration tests.
  });
});

test.describe("Accounts API: profile, photo, password @phase2 @api @security", () => {
  test.skip(!ALLOW_WRITES, WRITES_SKIP_REASON);

  test("PATCH /me/profile updates allowed fields; email, Aadhaar and Reg No cannot be changed", async ({ request }) => {
    const c = new AuthClient(request);
    const st = await createStudent(c, request, newStudentSeed("prof"));
    const update = {
      fullName: `${st.fullName} Updated`,
      fatherName: "Qa Father Two",
      dob: "2003-01-02",
      gender: "FEMALE",
      mobile: "8123456789",
      address: "[QA automated test] <script>alert(1)</script> नया पता",
      district: "Moradabad",
    };
    const res = await c.patchProfile({ ...update, email: uniqueEmail("hijack"), aadhaar: "999999999999", regNo: "VCS26-000001", role: "ADMIN" });
    const text = await res.text();
    expect([200, 422], text).toContain(res.status());
    if (res.status() === 422) {
      // Strict schema: unknown keys refused. Send the allowed fields only.
      expect((await c.patchProfile(update)).status()).toBe(200);
    }
    const p = (await (await c.profile()).json()) as ProfileDto;
    expect(p).toMatchObject(update); // stored as text, returned verbatim (escaping is the UI's job)
    expect(p.email).toBe(st.email);
    expect(p.regNo).toBe(st.regNo);
    expect(p.aadhaarMasked).toBe(maskedAadhaar(st.aadhaar));
    expect(((await (await c.me()).json()) as MeDto).role).toBe("STUDENT");
  });

  test("PATCH /me/profile invalid → 422 with fields", async ({ request }) => {
    const c = new AuthClient(request);
    await createStudent(c, request, newStudentSeed("prof422"));
    const body = await expectError(await c.patchProfile({ fullName: "", mobile: "12345", dob: "not-a-date", gender: "X", address: "", district: "" }), 422, "VALIDATION_FAILED");
    for (const f of ["fullName", "mobile", "dob"]) expect(body.error.fields?.[f], `fields.${f}`).toBeTruthy();
  });

  test("POST /me/photo: PNG → 200 PhotoDto (profile updated); > 2 MB → 413; fake image → 415", async ({ request }) => {
    const c = new AuthClient(request);
    await createStudent(c, request, newStudentSeed("photo"));
    const ok = await c.photo({ name: "new.png", mimeType: "image/png", buffer: TINY_PNG });
    expect(ok.status(), await ok.text()).toBe(200);
    const dto = (await ok.json()) as PhotoDto;
    expect(typeof dto.photoUrl).toBe("string");
    expect(dto.photoUrl.length).toBeGreaterThan(0);
    expect(((await (await c.profile()).json()) as ProfileDto).photoUrl).toBe(dto.photoUrl);
    await expectError(await c.photo({ name: "big.png", mimeType: "image/png", buffer: oversizePng() }), 413, "PAYLOAD_TOO_LARGE");
    await expectError(await c.photo({ name: "x.png", mimeType: "image/png", buffer: FAKE_EXE }), 415, "UNSUPPORTED_MEDIA");
    await expectError(await c.photo({ name: "x.jpg", mimeType: "image/jpeg", buffer: FAKE_HTML }), 415, "UNSUPPORTED_MEDIA");
  });

  test("POST /me/password: wrong current refused; right current → new password works, old does not", async ({ request, playwright }) => {
    const c = new AuthClient(request);
    const st = await createStudent(c, request, newStudentSeed("chpw"));
    const next = newPassword();
    const wrong = await c.changePassword("Not-my-password-1", next);
    expect(wrong.status(), await wrong.text()).toBeGreaterThanOrEqual(400);
    expect(wrong.status()).toBeLessThan(500);
    const mismatch = await expectError(await c.changePassword(st.password, next, "Other-pass-1"), 422, "VALIDATION_FAILED");
    expect(mismatch.error.fields?.confirm).toBeTruthy();
    const weak = await expectError(await c.changePassword(st.password, "short", "short"), 422, "VALIDATION_FAILED");
    expect(weak.error.fields?.next).toBeTruthy();

    const ok = await c.changePassword(st.password, next);
    expect(ok.status(), await ok.text()).toBe(200);
    const ctx = await freshContext(playwright);
    const fresh = new AuthClient(ctx);
    await expectError(await fresh.login(st.email, st.password), 401, "UNAUTHENTICATED");
    expect((await fresh.login(st.email, next)).status()).toBe(200);
    await ctx.dispose();
  });

  test("Aadhaar never appears in full in any response body", async ({ request }) => {
    const c = new AuthClient(request);
    const s = newStudentSeed("aadh");
    const bodies: [string, string][] = [];
    const reg = await c.register(s);
    bodies.push(["register", await reg.text()]);
    const code = await waitForCode(request, s.email);
    const ver = await c.verify(s.email, code);
    const verText = await ver.text();
    bodies.push(["verify", verText]);
    const regNo = (JSON.parse(verText) as MeDto).regNo!;
    bodies.push(["me", await (await c.me()).text()]);
    bodies.push(["profile", await (await c.profile()).text()]);
    bodies.push(["dashboard", await (await c.dashboard()).text()]);
    bodies.push(["patch profile", await (await c.patchProfile({ fullName: s.fullName, fatherName: s.fatherName, dob: s.dob, gender: s.gender, mobile: s.mobile, address: s.address, district: s.district })).text()]);
    bodies.push(["photo", await (await c.photo(PNG_PHOTO)).text()]);
    bodies.push(["login by Reg No", await (await c.login(regNo, s.password)).text()]);
    bodies.push(["login by email", await (await c.login(s.email, s.password)).text()]);
    for (const [where, body] of bodies) expectNoFullAadhaar(body, s.aadhaar, where);
    // The outbox emails must not contain it either.
    const mails = await (await request.get(api(`/dev/outbox?to=${encodeURIComponent(s.email)}`))).text();
    expectNoFullAadhaar(mails, s.aadhaar, "outbox email");
    expect(JSON.parse(bodies[3][1]).aadhaarMasked).toBe(maskedAadhaar(s.aadhaar));
  });
});
