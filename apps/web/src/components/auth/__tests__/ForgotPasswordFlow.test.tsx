import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byName, clearCsrfCookie, errorResponse, jsonResponse, setCsrfCookie } from "@/test/forms";
import { MockLink } from "@/test/next-mocks";
import { ForgotPasswordFlow } from "../ForgotPasswordFlow";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: nav.replace, push: vi.fn() }) }));

const fetchMock = vi.fn<typeof fetch>();
const bodyOf = (i: number) => JSON.parse(fetchMock.mock.calls[i][1]!.body as string);
const otpFirstBox = () => screen.getAllByRole("textbox").find((el) => el.getAttribute("autocomplete") === "one-time-code")!;

describe("ForgotPasswordFlow", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    nav.replace.mockReset();
    setCsrfCookie();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
  });

  it("goes email → code → new password → /login?reset=1", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
      .mockResolvedValueOnce(errorResponse(422, "VALIDATION_FAILED", "Invalid", { code: "Wrong or expired code" }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    const user = userEvent.setup();
    render(<ForgotPasswordFlow />);

    // Step 1
    await user.click(screen.getByRole("button", { name: /^send code$/i }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(byName("email")).toHaveAttribute("aria-invalid", "true");
    await user.type(byName("email"), "Ravi@Example.com");
    await user.click(screen.getByRole("button", { name: /^send code$/i }));
    expect(await screen.findByText(/if ravi@example.com is registered/i)).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/auth/password/forgot");
    expect(bodyOf(0)).toEqual({ email: "ravi@example.com" });
    expect(screen.getByRole("button", { name: /resend code in/i })).toBeDisabled();

    // Step 2: wrong code first
    await user.click(otpFirstBox());
    await user.paste("111111");
    await user.click(screen.getByRole("button", { name: /^verify code$/i }));
    expect(await screen.findByText("Wrong or expired code")).toBeInTheDocument();
    await user.click(otpFirstBox());
    await user.paste("654321");
    await user.click(screen.getByRole("button", { name: /^verify code$/i }));
    expect(bodyOf(2)).toEqual({ email: "ravi@example.com", code: "654321" });

    // Step 3
    expect(await screen.findByLabelText(/^new password/i)).toBeInTheDocument();
    await user.type(byName("password"), "newpass123");
    await user.type(byName("confirmPassword"), "newpass124");
    await user.click(screen.getByRole("button", { name: /^reset password$/i }));
    expect(screen.getByText("Passwords do not match")).toBeInTheDocument();
    await user.clear(byName("confirmPassword"));
    await user.type(byName("confirmPassword"), "newpass123");
    await user.click(screen.getByRole("button", { name: /^reset password$/i }));
    await vi.waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/login?reset=1"));
    expect(fetchMock.mock.calls[3][0]).toBe("/api/v1/auth/password/reset");
    expect(bodyOf(3)).toEqual({ email: "ravi@example.com", code: "654321", password: "newpass123", confirmPassword: "newpass123" });
  });
});
