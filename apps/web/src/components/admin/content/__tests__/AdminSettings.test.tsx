import type { AdminSettingsDto } from "@vc/shared";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byName, clearCsrfCookie, setCsrfCookie } from "@/test/forms";
import { MockLink } from "@/test/next-mocks";
import { AdminSettings } from "../AdminSettings";
import { SLOW, callsTo, fail, jsonBody, ok, routeFetch } from "./helpers";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));

const fetchMock = vi.fn<typeof fetch>();

const SETTINGS: AdminSettingsDto = {
  contact: {
    phones: ["9084569937", "7505698729"],
    whatsapp: "9084569937",
    address: { line1: "Mohalla Milkiyan, Palanpur Road", town: "Seohara", district: "Bijnor", state: "Uttar Pradesh", country: "India" },
    hours: { short: "Mon–Sat 9 AM – 7 PM", long: "Monday to Saturday, 9:00 AM - 7:00 PM" },
  },
  updatedAt: { contact: "2026-12-18T06:30:00.000Z" },
};
const BANK = { accountName: "Vishal Computers", bankName: "State Bank of India", accountNo: "12345678901", ifsc: "SBIN0001234" };

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

describe("Admin settings", SLOW, () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    navigation.hardNavigate.mockReset();
    setCsrfCookie();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
    document.body.style.overflow = "";
  });

  it("bank form: validates account number and IFSC, then PUTs bankDetailsSchema", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/settings": ok(SETTINGS),
        "PUT /admin/settings/bank": (init) => json({ ...SETTINGS, bank: jsonBody(init), updatedAt: { ...SETTINGS.updatedAt, bank: "2026-12-19T04:00:00.000Z" } }),
      }),
    );
    const user = userEvent.setup();
    render(<AdminSettings />);
    const form = await screen.findByTestId("bank-form");
    expect(screen.getAllByText(/within about a minute/).length).toBeGreaterThan(0);
    expect(within(form).queryByTestId("bank-remove")).toBeNull();

    await user.type(byName("accountName", form), BANK.accountName);
    await user.type(byName("bankName", form), BANK.bankName);
    await user.type(byName("accountNo", form), "12AB");
    await user.type(byName("ifsc", form), "sbin1234");
    await user.click(within(form).getByTestId("bank-save"));
    expect(byName("accountNo", form)).toHaveAccessibleDescription(/Enter 6 to 18 digits/);
    expect(byName("ifsc", form)).toHaveAccessibleDescription(/Enter a valid IFSC code/);
    expect(callsTo(fetchMock, "PUT", "/admin/settings/bank")).toHaveLength(0);

    await user.clear(byName("accountNo", form));
    await user.type(byName("accountNo", form), BANK.accountNo);
    await user.clear(byName("ifsc", form));
    await user.type(byName("ifsc", form), "sbin0001234");
    await user.click(within(form).getByTestId("bank-save"));
    expect(await screen.findByText("Bank details have been saved.")).toBeInTheDocument();
    expect(jsonBody(callsTo(fetchMock, "PUT", "/admin/settings/bank")[0][1])).toEqual(BANK);
    expect(screen.getByTestId("bank-form")).toHaveTextContent("Last saved 19 Dec 2026, 9:30 am");
  });

  it("remove bank details asks first, then DELETEs", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/settings": ok({ ...SETTINGS, bank: BANK }),
        "DELETE /admin/settings/bank": ok(SETTINGS),
      }),
    );
    const user = userEvent.setup();
    render(<AdminSettings />);
    const form = await screen.findByTestId("bank-form");
    expect(byName("ifsc", form)).toHaveValue("SBIN0001234");
    await user.click(within(form).getByTestId("bank-remove"));
    const dialog = screen.getByRole("dialog", { name: "Remove bank details?" });
    expect(dialog).toHaveTextContent(/admission form will no longer show bank details/);
    await user.click(within(dialog).getByRole("button", { name: "Remove bank details" }));
    expect(await screen.findByText("Bank details have been removed.")).toBeInTheDocument();
    expect(callsTo(fetchMock, "DELETE", "/admin/settings/bank")).toHaveLength(1);
    expect(byName("ifsc", screen.getByTestId("bank-form"))).toHaveValue("");
    expect(within(screen.getByTestId("bank-form")).queryByTestId("bank-remove")).toBeNull();
  });

  it("contact form: up to 3 phones, mobile validation, PUTs contactSettingsSchema", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/settings": ok(SETTINGS),
        "PUT /admin/settings/contact": (init) => json({ ...SETTINGS, contact: jsonBody(init) }),
      }),
    );
    const user = userEvent.setup();
    render(<AdminSettings />);
    const form = await screen.findByTestId("contact-form");
    expect(byName("phones.1", form)).toHaveValue("7505698729");
    await user.click(within(form).getByRole("button", { name: "Add phone number" }));
    expect(within(form).queryByRole("button", { name: "Add phone number" })).toBeNull();
    await user.type(byName("phones.2", form), "12345");
    await user.clear(byName("hours.short", form));
    await user.click(within(form).getByTestId("contact-save"));
    expect(byName("phones.2", form)).toHaveAccessibleDescription(/valid 10-digit mobile/);
    expect(byName("hours.short", form)).toHaveAttribute("aria-invalid", "true");
    expect(callsTo(fetchMock, "PUT", "/admin/settings/contact")).toHaveLength(0);

    await user.clear(byName("phones.2", form));
    await user.type(byName("phones.2", form), "+91 98765 43210");
    await user.type(byName("hours.short", form), "Mon–Sat 10–6");
    await user.clear(byName("address.town", form));
    await user.type(byName("address.town", form), "Dhampur");
    await user.type(byName("address.pincode", form), "246746");
    await user.click(within(form).getByTestId("contact-save"));

    expect(await screen.findByText(/Contact details have been saved/)).toBeInTheDocument();
    expect(jsonBody(callsTo(fetchMock, "PUT", "/admin/settings/contact")[0][1])).toEqual({
      phones: ["9084569937", "7505698729", "9876543210"],
      whatsapp: "9084569937",
      address: { ...SETTINGS.contact.address, town: "Dhampur", pincode: "246746" },
      hours: { short: "Mon–Sat 10–6", long: SETTINGS.contact.hours.long },
    });
  });

  it("422 field errors from the server appear next to the fields", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/settings": ok(SETTINGS),
        "PUT /admin/settings/contact": fail(422, "VALIDATION_FAILED", "Please correct the highlighted fields.", { "address.line1": "Address looks wrong" }),
      }),
    );
    const user = userEvent.setup();
    render(<AdminSettings />);
    const form = await screen.findByTestId("contact-form");
    await user.click(within(form).getByTestId("contact-save"));
    await waitFor(() => expect(byName("address.line1", form)).toHaveAccessibleDescription("Address looks wrong"));
  });

  it("401 goes to login; 403 shows the admin-only panel", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/settings": fail(401, "UNAUTHENTICATED", "Sign in") }));
    const { unmount } = render(<AdminSettings />);
    await waitFor(() => expect(navigation.hardNavigate).toHaveBeenCalledWith(expect.stringContaining("/login")));
    unmount();
    fetchMock.mockImplementation(routeFetch({ "GET /admin/settings": fail(403, "FORBIDDEN", "Forbidden") }));
    render(<AdminSettings />);
    expect(await screen.findByTestId("admin-only-panel")).toBeInTheDocument();
  });
});
