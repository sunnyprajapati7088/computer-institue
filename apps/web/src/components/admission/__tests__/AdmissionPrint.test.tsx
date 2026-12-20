import type { DashboardDto } from "@vc/shared";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCsrfCookie, errorResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { resetSessionForTests } from "@/lib/session";
import { DashboardOverview } from "@/components/portal/DashboardOverview";
import { AdmissionPrintLayout } from "../AdmissionPrintLayout";
import { AdmissionPrintView } from "../AdmissionPrintView";
import { MyAdmissions } from "../MyAdmissions";
import { ADMISSION, DETAIL, ok, routeFetch } from "./fixtures";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));

const fetchMock = vi.fn<typeof fetch>();

describe("Printable admission form", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    navigation.hardNavigate.mockReset();
    setCsrfCookie();
    resetSessionForTests();
    window.history.replaceState(null, "", "/dashboard/admission/adm1/print");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
  });

  it("renders every section with photo, signature and bank details", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /me/admissions/adm1": ok(DETAIL) }));
    render(<AdmissionPrintView id="adm1" />);

    expect(await screen.findByRole("heading", { level: 1, name: /admission form \(प्रवेश फॉर्म\)/i })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/me/admissions/adm1");
    const sheet = screen.getByTestId("admission-sheet");
    expect(sheet).toHaveTextContent("VISHAL COMPUTERS SEOHARA");
    expect(sheet).toHaveTextContent("+91 90845 69937");
    expect(screen.getByTestId("admission-no")).toHaveTextContent("VCS/ADM/2026/0001");
    expect(screen.getByTestId("print-reg-no")).toHaveTextContent("VCS26-000123");
    expect(sheet).toHaveTextContent("18 Dec 2026");
    expect(screen.getByTestId("admission-status")).toHaveTextContent(/pending/i);
    expect(sheet).toHaveTextContent("Ram Lal");
    expect(sheet).toHaveTextContent("15 Jan 2003");
    expect(screen.getByTestId("print-aadhaar")).toHaveTextContent("XXXX XXXX 1234");
    expect(sheet).toHaveTextContent("12 Months");
    expect(screen.getByTestId("print-fee")).toHaveTextContent("₹8,000");
    expect(screen.getByTestId("print-qualification")).toHaveTextContent("12th pass (UP Board, 2024)");

    expect(screen.getByAltText("Photo of Sita Devi")).toHaveAttribute("src", DETAIL.student.photoUrl);
    expect(screen.getByAltText("Signature of the student")).toHaveAttribute("src", DETAIL.signatureUrl);
    const bank = screen.getByTestId("bank-details");
    expect(bank).toHaveTextContent("State Bank of India");
    expect(bank).toHaveTextContent("SBIN0001234");
    expect(bank).toHaveTextContent("vishal@sbi");
    expect(screen.queryByText(/pay the fee at the institute office/i)).toBeNull();

    expect(sheet).toHaveTextContent(/i hereby declare/i);
    const office = screen.getByTestId("office-use");
    for (const label of ["Received by", "Fee Receipt No", "Date", "Authorised Signature"]) expect(office).toHaveTextContent(label);
    expect(document.body.textContent).not.toMatch(/\d{12}/);
  });

  it("without bank, signature or photo: office payment line, blank signature line, empty Photo box", () => {
    const bare = { ...DETAIL, bank: undefined, signatureUrl: undefined, student: { ...DETAIL.student, photoUrl: undefined } };
    render(<AdmissionPrintLayout admission={bare} />);
    expect(screen.getByTestId("pay-at-office")).toHaveTextContent("Pay the fee at the institute office");
    expect(screen.queryByTestId("bank-details")).toBeNull();
    expect(screen.getByTestId("signature-box")).toHaveAttribute("data-empty", "true");
    expect(within(screen.getByTestId("signature-box")).queryByRole("img")).toBeNull();
    const photo = screen.getByTestId("photo-box");
    expect(photo).toHaveAttribute("data-empty", "true");
    expect(photo).toHaveTextContent("Photo");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("a broken photo or signature URL (expired signed link) falls back to the empty boxes", () => {
    render(<AdmissionPrintLayout admission={DETAIL} />);
    fireEvent.error(screen.getByAltText("Photo of Sita Devi"));
    fireEvent.error(screen.getByAltText("Signature of the student"));
    expect(screen.getByTestId("photo-box")).toHaveAttribute("data-empty", "true");
    expect(screen.getByTestId("signature-box")).toHaveAttribute("data-empty", "true");
  });

  it("never prints a full Aadhaar number, and shows the rejection reason", () => {
    const leaked = { ...DETAIL, status: "REJECTED" as const, remarks: "Photo is not clear", student: { ...DETAIL.student, aadhaarMasked: "2345 6789 0123" } };
    render(<AdmissionPrintLayout admission={leaked} />);
    expect(screen.getByTestId("print-aadhaar")).toHaveTextContent("XXXX XXXX 0123");
    expect(screen.getByTestId("admission-status")).toHaveTextContent(/rejected/i);
    expect(screen.getByTestId("admission-remarks")).toHaveTextContent("Photo is not clear");
  });

  it("right after applying shows a focused success message; the Print button calls window.print", async () => {
    window.history.replaceState(null, "", "/dashboard/admission/adm1/print?created=1");
    const print = vi.fn();
    vi.stubGlobal("print", print);
    fetchMock.mockImplementation(routeFetch({ "GET /me/admissions/adm1": ok(DETAIL) }));
    const user = userEvent.setup();
    render(<AdmissionPrintView id="adm1" />);
    const msg = await screen.findByText(/your admission form has been submitted/i);
    await vi.waitFor(() => expect(msg.closest("[tabindex='-1']")).toHaveFocus());
    const button = screen.getByRole("button", { name: "Print / Save as PDF" });
    expect(button).toHaveClass("print:hidden");
    await user.click(button);
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("someone else's or an unknown admission (404) shows not found", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /me/admissions/zzz": () => errorResponse(404, "NOT_FOUND", "Not found") }));
    render(<AdmissionPrintView id="zzz" />);
    expect(await screen.findByText(/admission form not found/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /print/i })).toBeNull();
  });
});

describe("My Admission and dashboard", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    setCsrfCookie();
    resetSessionForTests();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
  });

  it("lists admissions with status, rejection reason and print links", async () => {
    const rejected = { ...ADMISSION, id: "adm2", admissionNo: "VCS/ADM/2026/0002", courseSlug: "dca", courseName: "DCA", status: "REJECTED" as const, remarks: "Documents missing" };
    fetchMock.mockImplementation(routeFetch({ "GET /me/admissions": ok([rejected, ADMISSION]) }));
    render(<MyAdmissions />);
    const items = await screen.findAllByTestId("admission-item");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByTestId("admission-status")).toHaveTextContent(/rejected/i);
    expect(items[0]).toHaveTextContent("Documents missing");
    expect(within(items[1]).getByTestId("admission-status")).toHaveTextContent(/pending/i);
    expect(within(items[1]).getByRole("link", { name: /view \/ print form/i })).toHaveAttribute("href", "/dashboard/admission/adm1/print");
    expect(within(items[0]).getByRole("link", { name: "Apply again" })).toHaveAttribute("href", "/dashboard/admission/new?course=dca");
    expect(screen.getByRole("link", { name: "Apply for a course" })).toHaveAttribute("href", "/dashboard/admission/new");
  });

  it("empty state invites the student to apply", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /me/admissions": ok([]) }));
    render(<MyAdmissions />);
    expect(await screen.findByTestId("admissions-empty")).toHaveTextContent(/not applied for a course yet/i);
    for (const link of screen.getAllByRole("link", { name: "Apply for a course" })) expect(link).toHaveAttribute("href", "/dashboard/admission/new");
  });

  it("dashboard shows the latest admission's status and links to My Admission", async () => {
    const dash: DashboardDto = {
      counts: { totalCourses: 1, activeCourses: 1, completedCourses: 0, certificates: 0 },
      profile: { regNo: "VCS26-000123", fullName: "Sita Devi", email: "s@example.com", mobile: "9876543210", aadhaarMasked: "XXXX XXXX 1234" },
      latestAdmission: { ...ADMISSION, status: "APPROVED" },
      unreadNotifications: 0,
    };
    fetchMock.mockImplementation(routeFetch({ "GET /me/dashboard": ok(dash) }));
    render(<DashboardOverview />);
    const card = await screen.findByTestId("latest-admission");
    await within(card).findByText("VCS/ADM/2026/0001");
    expect(within(card).getByTestId("admission-status")).toHaveTextContent(/approved/i);
    expect(within(card).getByRole("link", { name: /view \/ print form/i })).toHaveAttribute("href", "/dashboard/admission/adm1/print");
    expect(within(card).getByRole("link", { name: "My Admission" })).toHaveAttribute("href", "/dashboard/admission");
    expect(screen.getByTestId("count-activeCourses")).toHaveTextContent("1");
  });
});
