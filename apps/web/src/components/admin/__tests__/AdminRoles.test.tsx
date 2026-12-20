import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ok, routeFetch } from "@/components/admission/__tests__/fixtures";
import { ADMIN_NAV, adminNavFor, isAdminOnlyPath } from "@/lib/nav";
import { resetSessionForTests } from "@/lib/session";
import { clearCsrfCookie, errorResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { AdminShell } from "../AdminShell";
import { ADMIN_ME, STAFF_ME } from "./adminFixtures";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
const route = vi.hoisted(() => ({ pathname: "/admin" }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  navigation.hardNavigate.mockReset();
  setCsrfCookie();
  resetSessionForTests();
  route.pathname = "/admin";
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearCsrfCookie();
  localStorage.clear();
});

const menuHrefs = () =>
  within(screen.getByRole("navigation", { name: "Admin menu" }))
    .getAllByRole("link")
    .map((a) => a.getAttribute("href"));

describe("Admin navigation and roles", () => {
  it("ADMIN_NAV has every Phase 6 page, grouped, with no 'coming soon'", () => {
    const hrefs = ADMIN_NAV.map((i) => i.href);
    for (const h of [
      "/admin",
      "/admin/admissions",
      "/admin/students",
      "/admin/results",
      "/admin/certificates",
      "/admin/enquiries",
      "/admin/stamp-orders",
      "/admin/notifications",
      "/admin/courses",
      "/admin/exams",
      "/admin/janseva-services",
      "/admin/stamp-types",
      "/admin/gallery",
      "/admin/settings",
      "/admin/users",
      "/admin/audit-log",
      "/admin/account",
    ])
      expect(hrefs).toContain(h);
    expect(ADMIN_NAV.some((i) => "soon" in i)).toBe(false);
    expect(isAdminOnlyPath("/admin/users")).toBe(true);
    expect(isAdminOnlyPath("/admin/exams/e1/questions")).toBe(true);
    expect(isAdminOnlyPath("/admin/students/s1")).toBe(false);
    expect(isAdminOnlyPath("/admin")).toBe(false);
    expect(adminNavFor("STAFF").every((i) => !i.adminOnly)).toBe(true);
  });

  it("STAFF does not see ADMIN-only items; groups are labelled", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /auth/me": ok(STAFF_ME) }));
    render(
      <AdminShell>
        <p>page</p>
      </AdminShell>,
    );
    expect(await screen.findByTestId("admin-role")).toHaveTextContent("Staff");
    const hrefs = menuHrefs();
    expect(hrefs).toEqual(expect.arrayContaining(["/admin", "/admin/students", "/admin/enquiries", "/admin/notifications", "/admin/account"]));
    for (const h of ["/admin/courses", "/admin/users", "/admin/audit-log", "/admin/settings", "/admin/gallery"]) expect(hrefs).not.toContain(h);
    expect(screen.getByRole("list", { name: "Daily work" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Content" })).toBeNull();
    expect(screen.getByText("page")).toBeInTheDocument();
  });

  it("ADMIN sees everything; the current page is marked", async () => {
    route.pathname = "/admin/users";
    fetchMock.mockImplementation(routeFetch({ "GET /auth/me": ok(ADMIN_ME) }));
    render(
      <AdminShell>
        <p>users page</p>
      </AdminShell>,
    );
    expect(await screen.findByTestId("admin-role")).toHaveTextContent("Administrator");
    expect(menuHrefs()).toEqual(expect.arrayContaining(["/admin/courses", "/admin/exams", "/admin/users", "/admin/audit-log", "/admin/settings"]));
    expect(screen.getByRole("link", { name: "Staff users" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Dashboard" })).not.toHaveAttribute("aria-current");
    expect(screen.getByText("users page")).toBeInTheDocument();
  });

  it("STAFF opening an ADMIN-only page sees the panel instead of the page", async () => {
    route.pathname = "/admin/audit-log";
    fetchMock.mockImplementation(routeFetch({ "GET /auth/me": ok(STAFF_ME) }));
    render(
      <AdminShell>
        <p>secret page</p>
      </AdminShell>,
    );
    const panel = await screen.findByTestId("admin-only-panel");
    expect(panel).toHaveTextContent("Only administrators can open this page");
    expect(screen.queryByText("secret page")).toBeNull();
  });

  it("a student sees no access; 401 goes to login", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /auth/me": ok({ id: "x", email: "s@example.com", role: "STUDENT" }) }));
    const { unmount } = render(
      <AdminShell>
        <p>page</p>
      </AdminShell>,
    );
    expect(await screen.findByTestId("no-access")).toBeInTheDocument();
    unmount();
    resetSessionForTests();
    fetchMock.mockImplementation(async () => errorResponse(401, "UNAUTHENTICATED", "Sign in"));
    render(
      <AdminShell>
        <p>page</p>
      </AdminShell>,
    );
    await vi.waitFor(() => expect(navigation.hardNavigate).toHaveBeenCalled());
    expect(String(navigation.hardNavigate.mock.calls[0][0])).toMatch(/^\/login\?/);
  });

  it("the phone menu button toggles the menu", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /auth/me": ok(STAFF_ME) }));
    const user = userEvent.setup();
    render(
      <AdminShell>
        <p>page</p>
      </AdminShell>,
    );
    const btn = screen.getByRole("button", { name: "Admin menu" });
    expect(btn).toHaveAttribute("aria-expanded", "false");
    await user.click(btn);
    expect(btn).toHaveAttribute("aria-expanded", "true");
  });
});
