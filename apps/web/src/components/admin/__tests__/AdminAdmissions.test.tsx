import type { AdminAdmissionRowDto, Paginated } from "@vc/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byName, clearCsrfCookie, errorResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { resetSessionForTests, setSession } from "@/lib/session";
import { ADMISSION, DETAIL, ok, routeFetch } from "@/components/admission/__tests__/fixtures";
import { AdminAdmissionDetail } from "../AdminAdmissionDetail";
import { AdminAdmissions } from "../AdminAdmissions";
import { AdminShell } from "../AdminShell";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin/admissions" }));

const fetchMock = vi.fn<typeof fetch>();

const ROW: AdminAdmissionRowDto = { ...ADMISSION, regNo: "VCS26-000123", studentName: "Sita Devi", email: "sita@example.com", mobile: "9876543210" };
const page = (items: AdminAdmissionRowDto[], total = items.length, p = 1): Paginated<AdminAdmissionRowDto> => ({ items, page: p, limit: 20, total });
const listUrls = () => fetchMock.mock.calls.map(([u]) => String(u)).filter((u) => u.startsWith("/api/v1/admin/admissions?"));

describe("Admin admissions", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    navigation.hardNavigate.mockReset();
    setCsrfCookie();
    resetSessionForTests();
    window.history.replaceState(null, "", "/admin/admissions");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
    localStorage.clear();
    document.body.style.overflow = "";
  });

  it("lists PENDING admissions by default; status filter, search and pagination change the query and the URL", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/admissions": ok(page([ROW], 45)) }));
    const user = userEvent.setup();
    render(<AdminAdmissions />);

    const row = (await screen.findAllByRole("row")).find((r) => r.getAttribute("data-testid") === "admin-row")!;
    expect(row).toHaveTextContent("VCS/ADM/2026/0001");
    expect(row).toHaveTextContent("VCS26-000123");
    expect(row).toHaveTextContent("Sita Devi");
    expect(within(row).getByTestId("admission-status")).toHaveTextContent(/pending/i);
    expect(within(row).getByRole("button", { name: /^approve/i })).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: /^reject/i })).toBeInTheDocument();
    expect(listUrls()[0]).toBe("/api/v1/admin/admissions?status=PENDING&page=1&limit=20");
    expect(screen.getByText("Showing 1–20 of 45")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    await vi.waitFor(() => expect(listUrls().at(-1)).toBe("/api/v1/admin/admissions?status=PENDING&page=2&limit=20"));
    expect(window.location.search).toBe("?page=2");

    await user.type(byName("q"), "sita");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await vi.waitFor(() => expect(listUrls().at(-1)).toBe("/api/v1/admin/admissions?status=PENDING&q=sita&page=1&limit=20"));

    await user.selectOptions(byName<HTMLSelectElement>("status"), "ALL");
    await vi.waitFor(() => expect(listUrls().at(-1)).toBe("/api/v1/admin/admissions?q=sita&page=1&limit=20"));
    expect(window.location.search).toBe("?status=ALL&q=sita");
  });

  it("reads the filters from the URL", async () => {
    window.history.replaceState(null, "", "/admin/admissions?status=approved&q=VCS26&page=3");
    fetchMock.mockImplementation(routeFetch({ "GET /admin/admissions": ok(page([], 0, 3)) }));
    render(<AdminAdmissions />);
    expect(await screen.findByTestId("admin-empty")).toBeInTheDocument();
    expect(listUrls()).toEqual(["/api/v1/admin/admissions?status=APPROVED&q=VCS26&page=3&limit=20"]);
    expect(byName("q")).toHaveValue("VCS26");
  });

  it("reject needs a reason: an accessible dialog, Escape closes it and focus returns", async () => {
    let body: unknown = null;
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/admissions": ok(page([ROW])),
        "POST /admin/admissions/adm1/reject": (init) => {
          body = JSON.parse(String(init?.body));
          return new Response(JSON.stringify({ ...ADMISSION, status: "REJECTED", remarks: "Photo is not clear" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        },
      }),
    );
    const user = userEvent.setup();
    render(<AdminAdmissions />);
    const rejectBtn = await screen.findByRole("button", { name: "Reject VCS/ADM/2026/0001" });

    await user.click(rejectBtn);
    let dialog = screen.getByRole("dialog", { name: "Reject admission?" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(byName("remarks", dialog)).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(rejectBtn).toHaveFocus();

    await user.click(rejectBtn);
    dialog = screen.getByRole("dialog", { name: "Reject admission?" });
    await user.click(within(dialog).getByRole("button", { name: /^reject admission/i }));
    expect(within(dialog).getByText("Please give a reason")).toBeInTheDocument();
    expect(byName("remarks", dialog)).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);

    await user.type(byName("remarks", dialog), "Photo is not clear");
    await user.click(within(dialog).getByRole("button", { name: /^reject admission/i }));
    expect(await screen.findByText("Admission VCS/ADM/2026/0001 has been rejected.")).toBeInTheDocument();
    expect(body).toEqual({ remarks: "Photo is not clear" });
    expect(screen.queryByRole("dialog")).toBeNull();
    const row = screen.getByTestId("admin-row");
    expect(within(row).getByTestId("admission-status")).toHaveTextContent(/rejected/i);
    expect(within(row).queryByRole("button", { name: /^reject/i })).toBeNull();
  });

  it("approve: remarks are optional (empty → no remarks sent); Tab stays inside the dialog", async () => {
    let body: unknown = "unset";
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/admissions": ok(page([ROW])),
        "POST /admin/admissions/adm1/approve": (init) => {
          body = JSON.parse(String(init?.body));
          return new Response(JSON.stringify({ ...ADMISSION, status: "APPROVED" }), { status: 200, headers: { "content-type": "application/json" } });
        },
      }),
    );
    const user = userEvent.setup();
    render(<AdminAdmissions />);
    await user.click(await screen.findByRole("button", { name: "Approve VCS/ADM/2026/0001" }));
    const dialog = screen.getByRole("dialog", { name: "Approve admission?" });
    for (let i = 0; i < 6; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    await user.click(within(dialog).getByRole("button", { name: "Approve admission" }));
    expect(await screen.findByText("Admission VCS/ADM/2026/0001 has been approved.")).toBeInTheDocument();
    expect(body).toEqual({});
  });

  it("409 (already decided by someone else) explains it and reloads the list", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/admissions": ok(page([ROW])),
        "POST /admin/admissions/adm1/approve": () => errorResponse(409, "CONFLICT", "Only pending admissions can be decided"),
      }),
    );
    const user = userEvent.setup();
    render(<AdminAdmissions />);
    await user.click(await screen.findByRole("button", { name: "Approve VCS/ADM/2026/0001" }));
    await user.click(screen.getByRole("button", { name: "Approve admission" }));
    expect(await screen.findByText(/already been decided/i)).toBeInTheDocument();
    await vi.waitFor(() => expect(listUrls()).toHaveLength(2));
  });

  it("a student (API 403) sees no access and no action buttons", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/admissions": () => errorResponse(403, "FORBIDDEN", "Forbidden") }));
    render(<AdminAdmissions />);
    expect(await screen.findByRole("heading", { name: "You don't have access to this page" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve|reject/i })).toBeNull();
  });

  it("the admin shell shows no access for a signed-in student without calling admin APIs", () => {
    setSession({ id: "u1", email: "sita@example.com", role: "STUDENT", fullName: "Sita Devi" });
    render(
      <AdminShell>
        <p>secret admin content</p>
      </AdminShell>,
    );
    expect(screen.getByTestId("no-access")).toHaveTextContent("You don't have access to this page");
    expect(screen.queryByText("secret admin content")).toBeNull();
  });

  it("the admin shell shows the page for staff", () => {
    setSession({ id: "a1", email: "staff@example.com", role: "STAFF", fullName: "Office Staff" });
    render(
      <AdminShell>
        <p>admin content</p>
      </AdminShell>,
    );
    expect(screen.getByText("admin content")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Admissions" })).toHaveAttribute("aria-current", "page");
  });

  it("detail page reuses the A4 form and offers the same actions", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/admissions/adm1": ok(DETAIL),
        "POST /admin/admissions/adm1/reject": () =>
          new Response(JSON.stringify({ ...ADMISSION, status: "REJECTED", remarks: "Incomplete" }), { status: 200, headers: { "content-type": "application/json" } }),
      }),
    );
    const user = userEvent.setup();
    render(<AdminAdmissionDetail id="adm1" />);
    expect(await screen.findByRole("heading", { level: 2, name: /admission form/i })).toBeInTheDocument();
    expect(screen.getByTestId("bank-details")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Print / Save as PDF" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reject" }));
    const dialog = screen.getByRole("dialog");
    await user.type(byName("remarks", dialog), "Incomplete");
    await user.click(within(dialog).getByRole("button", { name: "Reject admission" }));
    expect(await screen.findByText("Admission VCS/ADM/2026/0001 has been rejected.")).toBeInTheDocument();
    expect(screen.getByTestId("admission-remarks")).toHaveTextContent("Incomplete");
    expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  });
});
