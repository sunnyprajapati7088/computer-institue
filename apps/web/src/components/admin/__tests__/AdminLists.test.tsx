import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ok, routeFetch } from "@/components/admission/__tests__/fixtures";
import { resetSessionForTests, setSession } from "@/lib/session";
import { byName, clearCsrfCookie, errorResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { AdminCertificates } from "../ops/AdminCertificates";
import { AdminDashboard } from "../ops/AdminDashboard";
import { AdminEnquiries } from "../ops/AdminEnquiries";
import { AdminResults } from "../ops/AdminResults";
import { AdminStudentDetail } from "../ops/AdminStudentDetail";
import { AdminStudents } from "../ops/AdminStudents";
import { DataTable } from "../table/DataTable";
import { ADMIN_ME, CERT_ROW, ENQUIRY, RESULT_ROW, STAFF_ME, STATS, STUDENT_DETAIL, STUDENT_ROW, pageOf } from "./adminFixtures";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin" }));

const fetchMock = vi.fn<typeof fetch>();
const urls = (prefix: string) => fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith(`/api/v1${prefix}`));

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  navigation.hardNavigate.mockReset();
  setCsrfCookie();
  resetSessionForTests();
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearCsrfCookie();
  localStorage.clear();
  document.body.style.overflow = "";
});

describe("DataTable", () => {
  it("has a caption, column headers with scope and a focusable named scroll region", () => {
    render(
      <DataTable caption="Things" columns={["Name", { label: "Actions", srOnly: true }]}>
        <tr>
          <th scope="row">A</th>
          <td>x</td>
        </tr>
      </DataTable>,
    );
    const region = screen.getByRole("region", { name: "Things" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(region.className).toMatch(/relative/);
    expect(region.className).toMatch(/overflow-x-auto/);
    const table = screen.getByRole("table", { name: "Things" });
    expect(table).toHaveAttribute("data-testid", "data-table");
    for (const th of within(table).getAllByRole("columnheader")) expect(th).toHaveAttribute("scope", "col");
  });
});

describe("Admin dashboard", () => {
  it("shows the stats as cards that link to the filtered lists; ADMIN-only cards hidden for STAFF", async () => {
    setSession(STAFF_ME);
    fetchMock.mockImplementation(routeFetch({ "GET /admin/stats": ok(STATS) }));
    render(<AdminDashboard />);
    expect(screen.getByRole("heading", { level: 1, name: /admin dashboard/i })).toBeInTheDocument();
    const pending = await screen.findByText("Pending admissions");
    const card = pending.closest("[data-testid=stat-card]")!;
    expect(card).toHaveAttribute("data-key", "admissions.pending");
    expect(card).toHaveAttribute("href", "/admin/admissions?status=PENDING");
    expect(within(card as HTMLElement).getByTestId("stat-value")).toHaveTextContent("3");
    const byKey = (k: string) => screen.queryAllByTestId("stat-card").find((c) => c.getAttribute("data-key") === k);
    expect(byKey("enquiries.new")).toHaveAttribute("href", "/admin/enquiries?status=NEW");
    expect(byKey("stampOrders.open")).toHaveAttribute("href", "/admin/stamp-orders");
    expect(byKey("content.examsWithoutQuestions")).toBeUndefined();
    expect(screen.getByTestId("admin-stats")).toBeInTheDocument();
  });

  it("ADMIN also sees exams without questions → /admin/exams", async () => {
    setSession(ADMIN_ME);
    fetchMock.mockImplementation(routeFetch({ "GET /admin/stats": ok(STATS) }));
    render(<AdminDashboard />);
    await screen.findByText("Exams without questions");
    const card = screen.getAllByTestId("stat-card").find((c) => c.getAttribute("data-key") === "content.examsWithoutQuestions");
    expect(card).toHaveAttribute("href", "/admin/exams");
  });
});

describe("Admin students", () => {
  beforeEach(() => window.history.replaceState(null, "", "/admin/students"));

  it("search and paging go to the API and the URL; locked badge; CSV only for ADMIN", async () => {
    setSession(STAFF_ME);
    fetchMock.mockImplementation(routeFetch({ "GET /admin/students": ok(pageOf([STUDENT_ROW], 45)) }));
    const user = userEvent.setup();
    render(<AdminStudents />);
    const row = await screen.findByTestId("student-row");
    expect(row).toHaveTextContent("VCS26-000123");
    expect(within(row).getByTestId("locked-badge")).toHaveTextContent("Locked");
    expect(within(row).getByRole("link", { name: "VCS26-000123" })).toHaveAttribute("href", "/admin/students/s1");
    expect(screen.queryByTestId("csv-download")).toBeNull();
    expect(urls("/admin/students")[0]).toBe("/api/v1/admin/students?page=1&limit=20");

    await user.click(within(screen.getByTestId("pagination")).getByRole("button", { name: "Next" }));
    await vi.waitFor(() => expect(urls("/admin/students").at(-1)).toBe("/api/v1/admin/students?page=2&limit=20"));
    expect(window.location.search).toBe("?page=2");

    await user.type(within(screen.getByTestId("search-box")).getByRole("searchbox"), "sita");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await vi.waitFor(() => expect(urls("/admin/students").at(-1)).toBe("/api/v1/admin/students?q=sita&page=1&limit=20"));
    expect(window.location.search).toBe("?q=sita");
  });

  it("ADMIN downloads the CSV with the current search", async () => {
    window.history.replaceState(null, "", "/admin/students?q=basti");
    setSession(ADMIN_ME);
    const createObjectURL = vi.fn(() => "blob:x");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/students": ok(pageOf([STUDENT_ROW])),
        "GET /admin/students/export.csv": () => new Response("﻿regNo\nVCS26-000123\n", { status: 200, headers: { "content-type": "text/csv" } }),
      }),
    );
    const user = userEvent.setup();
    render(<AdminStudents />);
    await user.click(await screen.findByTestId("csv-download"));
    await vi.waitFor(() => expect(click).toHaveBeenCalled());
    expect(urls("/admin/students/export.csv")).toEqual(["/api/v1/admin/students/export.csv?q=basti"]);
    expect(createObjectURL).toHaveBeenCalled();
    click.mockRestore();
  });

  it("student detail: masked Aadhaar, admissions link, unlock with confirm", async () => {
    let unlocked = 0;
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/students/s1": ok(STUDENT_DETAIL),
        "POST /admin/students/s1/unlock": () => {
          unlocked++;
          return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
        },
      }),
    );
    const user = userEvent.setup();
    render(<AdminStudentDetail id="s1" />);
    expect(await screen.findByTestId("aadhaar-masked")).toHaveTextContent("XXXX XXXX 1234");
    expect(screen.getByRole("link", { name: "VCS/ADM/2026/0001" })).toHaveAttribute("href", "/admin/admissions/adm1");
    expect(screen.getByRole("img", { name: /photo of sita devi/i })).toBeInTheDocument();

    await user.click(screen.getByTestId("unlock-account"));
    const dialog = screen.getByRole("dialog", { name: "Unlock this account?" });
    await user.click(within(dialog).getByRole("button", { name: "Unlock account" }));
    expect(await screen.findByText(/account has been unlocked/i)).toBeInTheDocument();
    expect(unlocked).toBe(1);
    expect(screen.queryByTestId("unlock-account")).toBeNull();
  });

  it("student detail: 404 says not found, 403 shows the admin-only panel", async () => {
    fetchMock.mockImplementation(routeFetch({}));
    const { unmount } = render(<AdminStudentDetail id="nope" />);
    expect(await screen.findByText("Student not found")).toBeInTheDocument();
    unmount();
    fetchMock.mockImplementation(async () => errorResponse(403, "FORBIDDEN", "Forbidden"));
    render(<AdminStudentDetail id="s1" />);
    expect(await screen.findByTestId("admin-only-panel")).toHaveTextContent("Only administrators can open this page");
  });
});

describe("Admin results", () => {
  it("reads filters from the URL, changes them in the URL, rows link to the admission", async () => {
    window.history.replaceState(null, "", "/admin/results?passed=false&courseSlug=dca");
    setSession(STAFF_ME);
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/results": ok(pageOf([RESULT_ROW])),
        "GET /courses": ok([{ slug: "dca", name: "DCA" }]),
      }),
    );
    const user = userEvent.setup();
    render(<AdminResults />);
    const row = await screen.findByTestId("result-row");
    expect(within(row).getByRole("link", { name: "VCS/ADM/2026/0001" })).toHaveAttribute("href", "/admin/admissions/adm1");
    expect(urls("/admin/results")[0]).toBe("/api/v1/admin/results?courseSlug=dca&passed=false&page=1&limit=20");
    expect(screen.queryByTestId("csv-download")).toBeNull();

    await user.selectOptions(screen.getByTestId("status-filter"), "EXPIRED");
    await vi.waitFor(() => expect(urls("/admin/results").at(-1)).toBe("/api/v1/admin/results?courseSlug=dca&status=EXPIRED&passed=false&page=1&limit=20"));
    expect(window.location.search).toBe("?courseSlug=dca&status=EXPIRED&passed=false");

    await user.selectOptions(screen.getByTestId("passed-filter"), "ALL");
    await vi.waitFor(() => expect(window.location.search).toBe("?courseSlug=dca&status=EXPIRED"));
  });
});

describe("Admin certificates", () => {
  it("status from the URL (lower case works) and rows link to the admission", async () => {
    window.history.replaceState(null, "", "/admin/certificates?status=available");
    fetchMock.mockImplementation(routeFetch({ "GET /admin/certificates": ok(pageOf([CERT_ROW])) }));
    render(<AdminCertificates />);
    const row = await screen.findByTestId("certificate-row");
    expect(within(row).getByRole("link", { name: "VCS/CERT/2026/0001" })).toHaveAttribute("href", "/admin/admissions/adm1");
    expect(urls("/admin/certificates")).toEqual(["/api/v1/admin/certificates?status=AVAILABLE&page=1&limit=20"]);
    expect(screen.getByTestId("status-filter")).toHaveValue("AVAILABLE");
  });

  it("empty list shows the empty state", async () => {
    window.history.replaceState(null, "", "/admin/certificates");
    fetchMock.mockImplementation(routeFetch({ "GET /admin/certificates": ok(pageOf([])) }));
    render(<AdminCertificates />);
    expect(await screen.findByTestId("empty-state")).toHaveTextContent("No certificates match");
    expect(screen.queryByTestId("pagination")).toBeNull();
  });
});

describe("Admin enquiries", () => {
  it("expands a row to read the message, changes status with select + save, tel/mailto links", async () => {
    window.history.replaceState(null, "", "/admin/enquiries?status=NEW");
    let body: unknown = null;
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/enquiries": ok(pageOf([ENQUIRY])),
        "PATCH /admin/enquiries/e1": (init) => {
          body = JSON.parse(String(init?.body));
          return new Response(JSON.stringify({ ...ENQUIRY, status: "CONTACTED" }), { status: 200, headers: { "content-type": "application/json" } });
        },
      }),
    );
    const user = userEvent.setup();
    render(<AdminEnquiries />);
    const row = await screen.findByTestId("enquiry-row");
    expect(urls("/admin/enquiries")[0]).toBe("/api/v1/admin/enquiries?status=NEW&page=1&limit=20");
    expect(within(row).getByRole("link", { name: /98765|91234/ })).toHaveAttribute("href", "tel:+919123456789");
    expect(within(row).getByRole("link", { name: "mohan@example.com" })).toHaveAttribute("href", "mailto:mohan@example.com");
    expect(screen.queryByTestId("enquiry-message")).toBeNull();

    const toggle = within(row).getByTestId("enquiry-toggle");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("enquiry-message")).toHaveTextContent("What is the fee for DCA?");
    const save = screen.getByTestId("enquiry-save");
    expect(save).toBeDisabled();
    await user.selectOptions(screen.getByTestId("enquiry-status-select"), "CONTACTED");
    await user.click(save);
    expect(await screen.findByText("Enquiry from Mohan Lal marked as Contacted.")).toBeInTheDocument();
    expect(body).toEqual({ status: "CONTACTED" });
    expect(within(screen.getByTestId("enquiry-row")).getByTestId("enquiry-status")).toHaveTextContent("Contacted");
    expect(byName<HTMLSelectElement>("status")).toHaveValue("NEW");
  });
});
