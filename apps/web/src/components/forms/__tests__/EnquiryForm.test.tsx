import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLink } from "@/test/next-mocks";
import { clearCsrfCookie, jsonResponse, setCsrfCookie } from "@/test/forms";
import { EnquiryForm } from "../EnquiryForm";

vi.mock("next/link", () => ({ default: MockLink }));

const fetchMock = vi.fn<typeof fetch>();

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/full name/i), "Ravi Kumar");
  await user.type(screen.getByLabelText(/^mobile/i), "98765 43210");
  await user.type(screen.getByLabelText(/^email/i), "ravi@example.com");
  await user.selectOptions(screen.getByLabelText(/i am interested in/i), "Custom Stamp / Mohar");
  await user.type(screen.getByLabelText(/your message/i), "I need a round stamp.");
}

describe("EnquiryForm", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    setCsrfCookie();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
  });

  it("shows client-side errors from the shared schema and does not submit", async () => {
    const user = userEvent.setup();
    render(<EnquiryForm />);
    await user.type(screen.getByLabelText(/^mobile/i), "12345");
    await user.click(screen.getByRole("button", { name: /send message/i }));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/full name/i)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/full name/i)).toHaveFocus();
    expect(screen.getByLabelText(/^mobile/i)).toHaveAccessibleDescription(/valid 10-digit mobile number/i);
    expect(screen.getByLabelText(/i am interested in/i)).toHaveAccessibleDescription("Select a service");
  });

  it("maps server field errors (422) onto the inputs", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(422, {
        error: { code: "VALIDATION_FAILED", message: "Invalid input", fields: { email: "This email domain is not allowed" } },
      }),
    );
    const user = userEvent.setup();
    render(<EnquiryForm />);
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: /send message/i }));

    expect(await screen.findByText("This email domain is not allowed")).toBeInTheDocument();
    expect(screen.getByLabelText(/^email/i)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent(/correct the highlighted fields/i);
  });

  it("posts normalised data with the CSRF header and shows a thank-you message", async () => {
    fetchMock.mockResolvedValue(jsonResponse(201, { ok: true }));
    const user = userEvent.setup();
    render(<EnquiryForm defaultSubject="Custom Stamp / Mohar" />);
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: /send message/i }));

    expect(await screen.findByText(/thank you, ravi kumar/i)).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/enquiries");
    expect(new Headers(init?.headers).get("x-csrf-token")).toBe("test-token");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      name: "Ravi Kumar",
      phone: "9876543210",
      email: "ravi@example.com",
      subject: "Custom Stamp / Mohar",
    });
  });

  it("shows a friendly message when rate limited", async () => {
    fetchMock.mockResolvedValue(jsonResponse(429, { error: { code: "RATE_LIMITED", message: "Too many" } }));
    const user = userEvent.setup();
    render(<EnquiryForm />);
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: /send message/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/too many attempts/i);
  });
});
