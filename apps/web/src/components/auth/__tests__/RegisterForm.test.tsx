import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byName, clearCsrfCookie, errorResponse, jsonResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { resetSessionForTests, sessionStore } from "@/lib/session";
import { RegisterForm } from "../RegisterForm";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: nav.replace, push: vi.fn() }), usePathname: () => "/register" }));

const fetchMock = vi.fn<typeof fetch>();
const file = (bytes: number, type = "image/jpeg", name = "me.jpg") => new File([new Uint8Array(bytes)], name, { type });

async function fillValid(user: ReturnType<typeof userEvent.setup>, opts: { photo?: boolean; consent?: boolean } = {}) {
  await user.type(byName("fullName"), "Ravi Kumar");
  await user.type(byName("fatherName"), "Ram Kumar");
  fireEvent.change(byName("dob"), { target: { value: "2004-05-10" } });
  await user.selectOptions(byName<HTMLSelectElement>("gender"), "MALE");
  await user.type(byName("mobile"), "9876543210");
  await user.type(byName("email"), "ravi@example.com");
  await user.type(byName<HTMLTextAreaElement>("address"), "Main Market, Seohara");
  await user.type(byName("district"), "Bijnor");
  await user.type(byName("pincode"), "246746");
  await user.type(byName("aadhaar"), "2345 6789 0123");
  if (opts.consent !== false) await user.click(byName("aadhaarConsent"));
  if (opts.photo !== false) await user.upload(byName("photo"), file(300 * 1024));
  await user.type(byName("password"), "secret123");
  await user.type(byName("confirmPassword"), "secret123");
}

const submit = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: /register & send code/i }));

describe("RegisterForm", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    nav.replace.mockReset();
    setCsrfCookie();
    resetSessionForTests();
    window.history.replaceState(null, "", "/register");
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    clearCsrfCookie();
    localStorage.clear();
  });

  it("defaults the state to Uttar Pradesh and names every control after the schema", () => {
    render(<RegisterForm />);
    expect(byName<HTMLSelectElement>("state").value).toBe("Uttar Pradesh");
    for (const n of ["fullName", "fatherName", "motherName", "dob", "gender", "mobile", "email", "address", "district", "pincode", "aadhaar", "aadhaarConsent", "photo", "password", "confirmPassword"]) {
      expect(byName(n)).toBeInTheDocument();
    }
    expect(screen.getByText(/stored encrypted; only the last 4 digits/i)).toBeInTheDocument();
  });

  it("validates with the shared schema: required fields, consent and photo", async () => {
    const user = userEvent.setup();
    render(<RegisterForm />);
    await submit(user);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(byName("fullName")).toHaveAttribute("aria-invalid", "true");
    expect(byName("fullName")).toHaveFocus();
    expect(byName("aadhaar")).toHaveAttribute("aria-invalid", "true");
    expect(byName("aadhaarConsent")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Consent is required")).toBeInTheDocument();
    expect(screen.getByText("Please upload your photograph")).toBeInTheDocument();
  });

  it("requires consent and a photo even when everything else is valid; checks password match", async () => {
    const user = userEvent.setup();
    render(<RegisterForm />);
    await fillValid(user, { photo: false, consent: false });
    await user.clear(byName("confirmPassword"));
    await user.type(byName("confirmPassword"), "secret124");
    await submit(user);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText("Consent is required")).toBeInTheDocument();
    expect(screen.getByText("Please upload your photograph")).toBeInTheDocument();
    expect(screen.getByText("Passwords do not match")).toBeInTheDocument();
  });

  it("rejects a photo over 2 MB or of the wrong type before upload", async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<RegisterForm />);
    await user.upload(byName("photo"), file(3 * 1024 * 1024));
    expect(screen.getByRole("alert")).toHaveTextContent(/too large.*maximum size is 2 MB/i);
    await user.upload(byName("photo"), file(1000, "application/pdf", "doc.pdf"));
    expect(screen.getByRole("alert")).toHaveTextContent(/JPEG, PNG or WEBP/i);
    expect(screen.queryByAltText(/selected file preview/i)).not.toBeInTheDocument();
  });

  it("sends multipart data, then shows the OTP step with a resend countdown, resends and verifies", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    fetchMock
      .mockResolvedValueOnce(jsonResponse(201, { email: "ravi@example.com", expiresInSec: 600, resendAfterSec: 60 }))
      .mockResolvedValueOnce(jsonResponse(200, { email: "ravi@example.com", expiresInSec: 600, resendAfterSec: 60 }))
      .mockResolvedValueOnce(jsonResponse(200, { id: "u1", email: "ravi@example.com", role: "STUDENT", regNo: "VCS26-000001", fullName: "Ravi Kumar" }));
    render(<RegisterForm />);
    await fillValid(user);
    await submit(user);

    expect(await screen.findByRole("heading", { name: /verify your email/i })).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/auth/register");
    const body = init?.body as FormData;
    expect(body.get("aadhaarConsent")).toBe("true");
    expect(body.get("aadhaar")).toBe("234567890123");
    expect(body.get("state")).toBe("Uttar Pradesh");
    expect(body.get("mobile")).toBe("9876543210");
    expect((body.get("photo") as File).name).toBe("me.jpg");
    expect(window.location.search).toBe("?step=verify&email=ravi%40example.com");
    // Step 1 is hidden, not unmounted: "Change email" would bring the typed values back.
    expect(byName("fullName")).toHaveValue("Ravi Kumar");
    expect(byName("fullName")).not.toBeVisible();

    const resend = screen.getByRole("button", { name: /resend code in 1:00/i });
    expect(resend).toBeDisabled();
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getByRole("button", { name: /resend code in 0:30/i })).toBeDisabled();
    act(() => vi.advanceTimersByTime(31_000));
    const ready = screen.getByRole("button", { name: /^resend code$/i });
    expect(ready).toBeEnabled();
    await user.click(ready);
    expect(await screen.findByText(/a new code has been sent/i)).toBeInTheDocument();
    expect(fetchMock.mock.calls[1][0]).toBe("/api/v1/auth/register/resend");
    expect(screen.getByRole("button", { name: /resend code in 1:00/i })).toBeDisabled();

    // Paste the whole code into the first box.
    const first = screen.getAllByRole("textbox").find((el) => el.getAttribute("autocomplete") === "one-time-code")!;
    await user.click(first);
    await user.paste("123456");
    expect(byName("code")).toHaveValue("123456");
    await user.click(screen.getByRole("button", { name: /verify & create account/i }));
    await vi.waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/dashboard"));
    expect(JSON.parse(fetchMock.mock.calls[2][1]!.body as string)).toEqual({ email: "ravi@example.com", code: "123456" });
    expect(sessionStore.get().me?.regNo).toBe("VCS26-000001");
  });

  it("shows a 409 conflict on the email field with links to login / reset", async () => {
    fetchMock.mockResolvedValueOnce(errorResponse(409, "CONFLICT", "Already registered", { email: "This email is already registered" }));
    const user = userEvent.setup();
    render(<RegisterForm />);
    await fillValid(user);
    await submit(user);
    expect(await screen.findByText("This email is already registered")).toBeInTheDocument();
    expect(byName("email")).toHaveAttribute("aria-invalid", "true");
    expect(byName("email")).toHaveFocus();
    expect(screen.getByRole("link", { name: /reset your password/i })).toHaveAttribute("href", "/forgot-password");
  });

  it("shows a 422 code error on the OTP step", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(201, { email: "ravi@example.com", expiresInSec: 600, resendAfterSec: 60 }))
      .mockResolvedValueOnce(errorResponse(422, "VALIDATION_FAILED", "Invalid", { code: "Wrong or expired code" }));
    const user = userEvent.setup();
    render(<RegisterForm />);
    await fillValid(user);
    await submit(user);
    await screen.findByRole("heading", { name: /verify your email/i });
    const first = screen.getAllByRole("textbox").find((el) => el.getAttribute("autocomplete") === "one-time-code")!;
    await user.click(first);
    await user.paste("999999");
    await user.click(screen.getByRole("button", { name: /verify & create account/i }));
    expect(await screen.findByText("Wrong or expired code")).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("after a reload on step 2 (?step=verify&email=) asks for email + code", async () => {
    window.history.replaceState(null, "", "/register?step=verify&email=ravi%40example.com");
    render(<RegisterForm />);
    expect(await screen.findByRole("heading", { name: /verify your email/i })).toBeInTheDocument();
    const emailInputs = document.querySelectorAll<HTMLInputElement>('input[name="email"]');
    expect(Array.from(emailInputs).some((el) => el.type === "email" && el.value === "ravi@example.com" && el.checkVisibility?.() !== false)).toBe(true);
    expect(screen.getByRole("button", { name: /^resend code$/i })).toBeEnabled();
  });
});
