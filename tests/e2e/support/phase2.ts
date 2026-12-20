/**
 * Phase 2 (student accounts) helpers: test data, an API client that sends CSRF on every write, OTP reading
 * from the local outbox, a `student` fixture for logged-in UI tests, cookie parsing and UI form helpers.
 *
 * Contract: packages/shared/src/api.ts ("Phase 2: accounts"), schemas/auth.ts, enums.ts (OTP_RULES, LOGIN_RULES).
 * Everything here that POSTs must only run with ALLOW_WRITES=1 (the write guard also requires mailLocal: true,
 * so codes are only ever "sent" to the API's in-memory outbox, never to a real inbox).
 */
import {
  expect,
  test as base,
  type APIRequestContext,
  type APIResponse,
  type Locator,
  type Page,
} from "@playwright/test";
import {
  CSRF_HEADER,
  REG_NO_PATTERN,
  SESSION_COOKIE,
  STUDENT_PHOTO_FIELD,
  type CsrfDto,
  type MeDto,
  type OutboxEmailDto,
} from "@vc/shared";
import { API_PREFIX, API_URL, WEB_URL, api } from "./env";
import { QA_TAG, TINY_PNG } from "./phase1";

/* ---------------------------------------------------------------- test data */

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const randLetters = (n: number) => Array.from({ length: n }, () => LETTERS[Math.floor(Math.random() * 26)]).join("");
const randDigits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join("");
export const rand = (): string => Math.random().toString(36).slice(2, 8);

/** Unique, lower-case, never-deliverable address (.test TLD). */
export const uniqueEmail = (tag = "t"): string => `qa+${tag}-${Date.now()}-${rand()}@example.test`;
/** 12 digits, first digit 2-9 (aadhaarField). Random so a unique-Aadhaar rule never collides between tests. */
export const randomAadhaar = (): string => `${2 + Math.floor(Math.random() * 8)}${randDigits(11)}`;
export const randomMobile = (): string => `9${randDigits(9)}`;
/** Meets passwordField: ≥ 8 chars, a letter and a digit. */
export const newPassword = (): string => `QaPass-${rand()}-7`;

/** Reg No anywhere in a string (REG_NO_PATTERN is anchored). */
export const REG_NO_IN_TEXT = new RegExp(REG_NO_PATTERN.source.replace(/^\^/, "").replace(/\$$/, ""));

export interface StudentSeed {
  fullName: string;
  fatherName: string;
  motherName: string;
  dob: string;
  gender: "MALE" | "FEMALE" | "OTHER";
  mobile: string;
  email: string;
  address: string;
  district: string;
  state: string;
  pincode: string;
  aadhaar: string;
  password: string;
}

/** Valid registerSchema data. The first name is a random word so the header can be checked for it. */
export function newStudentSeed(tag = "t"): StudentSeed {
  const first = `Qa${randLetters(6)}`;
  return {
    fullName: `${first} Student`,
    fatherName: "Qa Father",
    motherName: "Qa Mother",
    dob: "2004-05-17",
    gender: "MALE",
    mobile: randomMobile(),
    email: uniqueEmail(tag),
    address: `${QA_TAG} Main Road, Seohara`,
    district: "Bijnor",
    state: "Uttar Pradesh",
    pincode: "246746",
    aadhaar: randomAadhaar(),
    password: newPassword(),
  };
}
export const firstName = (s: Pick<StudentSeed, "fullName">): string => s.fullName.split(" ")[0];
export const last4 = (aadhaar: string): string => aadhaar.slice(-4);
export const maskedAadhaar = (aadhaar: string): string => `XXXX XXXX ${last4(aadhaar)}`;

export interface UploadFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}
export const PNG_PHOTO: UploadFile = { name: "photo.png", mimeType: "image/png", buffer: TINY_PNG };

/** Multipart body for POST /auth/register: registerSchema fields as strings + `photo`. */
export function registerMultipart(
  s: StudentSeed,
  opts: { photo?: UploadFile | null; omit?: string[]; override?: Record<string, string> } = {},
): Record<string, string | UploadFile> {
  const body: Record<string, string | UploadFile> = {
    fullName: s.fullName,
    fatherName: s.fatherName,
    motherName: s.motherName,
    dob: s.dob,
    gender: s.gender,
    mobile: s.mobile,
    email: s.email,
    address: s.address,
    district: s.district,
    state: s.state,
    pincode: s.pincode,
    aadhaar: s.aadhaar,
    aadhaarConsent: "true",
    password: s.password,
    confirmPassword: s.password,
    ...opts.override,
  };
  const photo = opts.photo === undefined ? PNG_PHOTO : opts.photo;
  if (photo) body[STUDENT_PHOTO_FIELD] = photo;
  for (const k of opts.omit ?? []) delete body[k];
  return body;
}

/* ---------------------------------------------------------------- API client */

/**
 * Thin client for the Phase 2 endpoints. `base` is an origin (API_URL, or WEB_URL to go through the web
 * app's same-origin /api proxy so cookies land on the web origin). The request context keeps the cookies
 * (vc_csrf, vc_session). Every write fetches a fresh CSRF token first unless `csrf: false`.
 */
export class AuthClient {
  constructor(
    readonly request: APIRequestContext,
    readonly base: string = API_URL,
  ) {}

  url(path: string): string {
    return `${this.base}${API_PREFIX}${path}`;
  }

  async csrfHeaders(): Promise<Record<string, string>> {
    const res = await this.request.get(this.url("/auth/csrf"));
    if (res.status() !== 200) throw new Error(`GET /auth/csrf → ${res.status()}`);
    return { [CSRF_HEADER]: ((await res.json()) as CsrfDto).csrfToken };
  }

  async write(
    method: "POST" | "PATCH",
    path: string,
    opts: { data?: unknown; multipart?: Record<string, string | UploadFile>; csrf?: boolean; headers?: Record<string, string> } = {},
  ): Promise<APIResponse> {
    const headers = { ...(opts.csrf === false ? {} : await this.csrfHeaders()), ...opts.headers };
    return this.request.fetch(this.url(path), {
      method,
      headers,
      ...(opts.multipart ? { multipart: opts.multipart } : { data: opts.data ?? {} }),
    });
  }

  register(s: StudentSeed, opts?: Parameters<typeof registerMultipart>[1]): Promise<APIResponse> {
    return this.write("POST", "/auth/register", { multipart: registerMultipart(s, opts) });
  }
  resend(email: string): Promise<APIResponse> {
    return this.write("POST", "/auth/register/resend", { data: { email } });
  }
  verify(email: string, code: string): Promise<APIResponse> {
    return this.write("POST", "/auth/register/verify", { data: { email, code } });
  }
  login(userId: string, password: string, remember = false): Promise<APIResponse> {
    return this.write("POST", "/auth/login", { data: { userId, password, remember } });
  }
  logout(): Promise<APIResponse> {
    return this.write("POST", "/auth/logout");
  }
  forgot(email: string): Promise<APIResponse> {
    return this.write("POST", "/auth/password/forgot", { data: { email } });
  }
  verifyReset(email: string, code: string): Promise<APIResponse> {
    return this.write("POST", "/auth/password/verify", { data: { email, code } });
  }
  reset(email: string, code: string, password: string, confirmPassword = password): Promise<APIResponse> {
    return this.write("POST", "/auth/password/reset", { data: { email, code, password, confirmPassword } });
  }
  me(): Promise<APIResponse> {
    return this.request.get(this.url("/auth/me"));
  }
  profile(): Promise<APIResponse> {
    return this.request.get(this.url("/me/profile"));
  }
  dashboard(): Promise<APIResponse> {
    return this.request.get(this.url("/me/dashboard"));
  }
  patchProfile(body: Record<string, unknown>): Promise<APIResponse> {
    return this.write("PATCH", "/me/profile", { data: body });
  }
  photo(file: UploadFile): Promise<APIResponse> {
    return this.write("POST", "/me/photo", { multipart: { [STUDENT_PHOTO_FIELD]: file } });
  }
  changePassword(current: string, next: string, confirm = next): Promise<APIResponse> {
    return this.write("POST", "/me/password", { data: { current, next, confirm } });
  }

  /** Current vc_session value in this context's cookie jar (undefined if none). */
  async sessionToken(): Promise<string | undefined> {
    const state = await this.request.storageState();
    return state.cookies.find((c) => c.name === SESSION_COOKIE && c.value)?.value;
  }
}

/* ---------------------------------------------------------------- outbox (OTP codes) */

/** GET /dev/outbox?to=<email> (newest first). Only exists when the API runs with MAIL_DRIVER=outbox. */
export async function outbox(request: APIRequestContext, email: string): Promise<OutboxEmailDto[]> {
  const res = await request.get(api(`/dev/outbox?to=${encodeURIComponent(email)}`));
  if (res.status() !== 200) throw new Error(`GET /dev/outbox → ${res.status()} (is the API running with MAIL_DRIVER=outbox?)`);
  return (await res.json()) as OutboxEmailDto[];
}

/**
 * The 6-digit code in an email body. Prefer a number right after the word "code"/"OTP" (the body may also
 * contain the institute's 6-digit PIN code), else the first standalone 6-digit number.
 */
export function extractCode(text: string): string {
  const near = text.match(/(?:code|otp)[^0-9]{0,60}\b(\d{6})\b/i);
  const any = text.match(/\b(\d{6})\b/);
  const code = near?.[1] ?? any?.[1];
  if (!code) throw new Error(`No 6-digit code in email: ${text.slice(0, 300)}`);
  return code;
}

/** Waits until the outbox for `email` has more than `after` messages, returns the code in the newest one. */
export async function waitForCode(request: APIRequestContext, email: string, after = 0, timeout = 15_000): Promise<string> {
  let mails: OutboxEmailDto[] = [];
  await expect
    .poll(async () => (mails = await outbox(request, email)).length, { timeout, message: `no new email for ${email} in the outbox` })
    .toBeGreaterThan(after);
  expect(mails[0].to.toLowerCase()).toBe(email.toLowerCase());
  return extractCode(mails[0].text);
}

export const mailCount = async (request: APIRequestContext, email: string): Promise<number> => (await outbox(request, email)).length;

/** A 6-digit code that differs from `code` in every position. */
export const wrongCode = (code: string): string =>
  code
    .split("")
    .map((d) => String((Number(d) + 5) % 10))
    .join("");

/* ---------------------------------------------------------------- create a verified student */

export interface Student extends StudentSeed {
  regNo: string;
  me: MeDto;
}

/**
 * Register (multipart + photo) → read the code from the outbox → verify. The client's context ends up
 * logged in (vc_session). `mailRequest` reads the outbox (API_URL).
 */
export async function createStudent(client: AuthClient, mailRequest: APIRequestContext, seed = newStudentSeed()): Promise<Student> {
  const reg = await client.register(seed);
  expect(reg.status(), `register: ${await reg.text()}`).toBe(201);
  const code = await waitForCode(mailRequest, seed.email);
  const ver = await client.verify(seed.email, code);
  expect(ver.status(), `verify: ${await ver.text()}`).toBe(200);
  const me = (await ver.json()) as MeDto;
  expect(me.regNo ?? "").toMatch(REG_NO_PATTERN);
  return { ...seed, regNo: me.regNo!, me };
}

/**
 * Fixtures:
 *  - `student`: a verified student created through WEB_URL's /api proxy with the page's own context, so the
 *    browser is already logged in (vc_session cookie in the page context).
 *  - `studentClient`: the AuthClient bound to that browser context (same cookies).
 * Only use inside describes gated by ALLOW_WRITES.
 */
export const test = base.extend<{ studentClient: AuthClient; student: Student }>({
  studentClient: async ({ page }, use) => {
    await use(new AuthClient(page.context().request, WEB_URL));
  },
  student: async ({ studentClient, request }, use) => {
    await use(await createStudent(studentClient, request, newStudentSeed("ui")));
  },
});
export { expect };

/* ---------------------------------------------------------------- cookies */

/** All Set-Cookie header lines of a response. */
export const setCookieLines = (res: APIResponse): string[] =>
  res
    .headersArray()
    .filter((h) => h.name.toLowerCase() === "set-cookie")
    .map((h) => h.value);

/** The Set-Cookie line for `name` (the last one if several). */
export const setCookieFor = (res: APIResponse, name: string): string | undefined =>
  setCookieLines(res)
    .filter((l) => l.trim().startsWith(`${name}=`))
    .pop();

export const cookieValueOf = (line: string): string => line.split(";")[0].split("=").slice(1).join("=").trim();

/** Attributes of a Set-Cookie line, lower-cased keys: { httponly: "", samesite: "Lax", path: "/", ... } */
export function cookieAttrs(line: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of line.split(";").slice(1)) {
    const [k, ...v] = part.split("=");
    out[k.trim().toLowerCase()] = v.join("=").trim();
  }
  return out;
}

/** Host name of the API (for pre-seeding cookies into a fresh context). */
export const API_HOST = new URL(API_URL).hostname;

/* ---------------------------------------------------------------- UI helpers */

export const main = (page: Page): Locator => page.getByRole("main");

/** Select gender whether it is a <select> or a radio group. */
export async function setGender(scope: Locator, value: string): Promise<void> {
  const ctl = scope.locator('[name="gender"]');
  const type = await ctl.first().getAttribute("type");
  if ((await ctl.count()) > 1 || type === "radio") {
    await scope.locator(`[name="gender"][value="${value}"]`).check({ force: true });
    return;
  }
  const tag = await ctl.first().evaluate((el) => el.tagName.toLowerCase());
  if (tag === "select") {
    const match = await ctl
      .first()
      .locator("option")
      .evaluateAll(
        (os, v) => (os as HTMLOptionElement[]).find((o) => o.value === v || (o.textContent ?? "").trim().toLowerCase() === v.toLowerCase())?.value,
        value,
      );
    await ctl.first().selectOption(match ?? value);
  } else {
    await ctl.first().fill(value);
  }
}

/** Fill the /register form (step 1). Pass photo: null to leave the file input empty. */
export async function fillRegisterForm(
  page: Page,
  s: StudentSeed,
  opts: { photo?: UploadFile | null; consent?: boolean } = {},
): Promise<void> {
  const m = main(page);
  const f = (name: string) => m.locator(`[name="${name}"]`).first();
  // Wait until the form is hydrated (its mount effect sets dob max): a box ticked earlier can be reset.
  await expect(f("dob")).toHaveAttribute("max", /^\d{4}-\d{2}-\d{2}$/, { timeout: 15_000 });
  await f("fullName").fill(s.fullName);
  await f("fatherName").fill(s.fatherName);
  if (await f("motherName").count()) await f("motherName").fill(s.motherName);
  await f("dob").fill(s.dob);
  await setGender(m, s.gender);
  await f("mobile").fill(s.mobile);
  await f("email").fill(s.email);
  await f("address").fill(s.address);
  await f("district").fill(s.district);
  const state = f("state");
  if ((await state.evaluate((el) => el.tagName.toLowerCase())) === "select") {
    await state.selectOption({ label: s.state }).catch(() => state.selectOption(s.state));
  } else {
    await state.fill(s.state);
  }
  await f("pincode").fill(s.pincode);
  await f("aadhaar").fill(s.aadhaar);
  if (opts.consent !== false) await f("aadhaarConsent").check();
  await f("password").fill(s.password);
  await f("confirmPassword").fill(s.password);
  const photo = opts.photo === undefined ? PNG_PHOTO : opts.photo;
  if (photo) await m.locator('input[type="file"]').first().setInputFiles(photo);
}

export const BUTTON = {
  register: /^(register|create( my)? account|sign ?up|continue|next|submit)/i,
  verify: /^(verify|confirm|continue|submit)/i,
  login: /^(log ?in|sign ?in)/i,
  sendCode: /^(send|get( the)? code|continue|next|submit)/i,
  resetPassword: /^(reset|save|set|update|change|submit|continue)/i,
  save: /^(save|update|submit)/i,
  changePassword: /^(change|update|save|submit)/i,
  logout: /^(log ?out|sign ?out)/i,
} as const;

export const mainButton = (page: Page, name: RegExp): Locator => main(page).getByRole("button", { name }).first();

/** Visible OTP input(s): a single code field or 6 one-digit boxes. */
export const otpInputs = (page: Page): Locator =>
  main(page)
    // One code field, or one box per digit (boxes after the first are labelled "Digit n of 6").
    .locator('input[autocomplete="one-time-code"], input[name="code"], input[inputmode="numeric"][maxlength="1"], input[aria-label^="Digit "]')
    .filter({ visible: true });

export async function otpValue(page: Page): Promise<string> {
  const boxes = otpInputs(page);
  const n = await boxes.count();
  const values: string[] = [];
  for (let i = 0; i < n; i++) values.push(await boxes.nth(i).inputValue());
  return values.join("");
}

/** Type a code into the OTP step (single field or boxes). */
export async function fillOtp(page: Page, code: string): Promise<void> {
  const boxes = otpInputs(page);
  await expect(boxes.first()).toBeVisible();
  if ((await boxes.count()) === 1) {
    await boxes.first().fill(code);
  } else {
    await boxes.first().click();
    await page.keyboard.type(code, { delay: 30 });
  }
}

/** Fill the code and submit (unless the app auto-submits on the 6th digit). */
export async function submitOtp(page: Page, code: string, apiPath: string): Promise<void> {
  const auto = page
    .waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname.endsWith(apiPath), { timeout: 1_500 })
    .then(() => true)
    .catch(() => false);
  await fillOtp(page, code);
  if (!(await auto)) await mainButton(page, BUTTON.verify).click();
}

/** Login through /login. */
export async function loginViaUi(page: Page, userId: string, password: string, path = "/login"): Promise<void> {
  await page.goto(path);
  await main(page).locator('[name="userId"]').fill(userId);
  await main(page).locator('[name="password"]').first().fill(password);
  await mainButton(page, BUTTON.login).click();
}

/** Click a visible Logout control (opens the mobile menu first if needed) and wait for POST /auth/logout. */
export async function logoutViaUi(page: Page): Promise<void> {
  const ctl = page
    .getByRole("button", { name: BUTTON.logout })
    .or(page.getByRole("link", { name: BUTTON.logout }))
    .filter({ visible: true })
    .first();
  if (!(await ctl.isVisible().catch(() => false))) {
    const menu = page.getByRole("button", { name: /menu/i }).first();
    if (await menu.isVisible().catch(() => false)) await menu.click();
  }
  const done = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/auth/logout"));
  await ctl.click();
  expect((await done).status()).toBe(200);
  // The app navigates away from the portal after logout; let that finish so the next goto is not aborted.
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 10_000 }).not.toMatch(/^\/(dashboard|admin)(\/|$)/);
  await page.waitForLoadState("load");
}

/** pathname of the page's current URL. */
export const pathOf = (page: Page): string => new URL(page.url()).pathname;

/** The OTP step names the email: as text, or prefilled in the email box (/register/verify?email=). */
export async function expectEmailShown(page: Page, email: string): Promise<void> {
  await expect
    .poll(async () => {
      if (((await main(page).textContent()) ?? "").includes(email)) return true;
      const box = main(page).locator('input[name="email"]:not([type="hidden"])').filter({ visible: true });
      return (await box.count()) > 0 && (await box.first().inputValue()) === email;
    })
    .toBe(true);
}
