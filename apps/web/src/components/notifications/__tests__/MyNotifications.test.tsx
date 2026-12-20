import type { DashboardDto, NotificationDto, NotificationListDto } from "@vc/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockImage, MockLink } from "@/test/next-mocks";
import { ok, routeFetch } from "@/components/admission/__tests__/fixtures";
import { DashboardOverview } from "@/components/portal/DashboardOverview";
import { PortalShell } from "@/components/portal/PortalShell";
import { PORTAL_NAV, PORTAL_ROUTES } from "@/lib/nav";
import { resetUnreadForTests } from "@/lib/notifications";
import { resetSessionForTests, setSession } from "@/lib/session";
import { clearCsrfCookie, jsonResponse, setCsrfCookie } from "@/test/forms";
import { MyNotifications } from "../MyNotifications";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard/notifications", useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

const fetchMock = vi.fn<typeof fetch>();

const n = (id: string, read: boolean, title = `Note ${id}`): NotificationDto => ({
  id,
  title,
  body: `Body of ${id}`,
  createdAt: "2026-12-18T04:00:00.000Z",
  ...(read ? { readAt: "2026-12-18T05:00:00.000Z" } : {}),
});
const list = (items: NotificationDto[], unread: number, total = items.length): NotificationListDto => ({ items, page: 1, limit: 20, total, unread });

const STUDENT = { id: "s1", email: "sita@example.com", role: "STUDENT" as const, regNo: "VCS26-000123", fullName: "Sita Devi" };
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([u, init]) => [String(u), JSON.parse(String(init?.body))]);

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  setCsrfCookie();
  resetSessionForTests();
  resetUnreadForTests();
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearCsrfCookie();
  localStorage.clear();
});

describe("Student notifications", () => {
  it("is in the portal menu and protected routes", () => {
    expect(PORTAL_NAV.some((i) => i.href === "/dashboard/notifications")).toBe(true);
    expect(PORTAL_ROUTES).toContain("/dashboard/notifications");
  });

  it("lists newest first with unread styling, marks the visible unread ones read, and Mark all as read", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /me/notifications": ok(list([n("a", false, "Exam on Friday"), n("b", true, "Welcome")], 3)),
        "POST /me/notifications/read": () => jsonResponse(200, { ok: true }),
      }),
    );
    const user = userEvent.setup();
    render(<MyNotifications />);
    const items = await screen.findAllByTestId("notification-item");
    expect(items.map((i) => i.getAttribute("data-read"))).toEqual(["false", "true"]);
    expect(within(items[0]).getByText("New")).toBeInTheDocument();
    expect(within(items[0]).getByRole("heading", { name: "Exam on Friday" })).toBeInTheDocument();
    await vi.waitFor(() => expect(posts()).toEqual([["/api/v1/me/notifications/read", { ids: ["a"] }]]));

    await user.click(screen.getByTestId("mark-all-read"));
    expect(await screen.findByText("All notifications are marked as read.")).toBeInTheDocument();
    expect(posts()[1]).toEqual(["/api/v1/me/notifications/read", { all: true }]);
    expect(screen.getAllByTestId("notification-item").map((i) => i.getAttribute("data-read"))).toEqual(["true", "true"]);
    expect(screen.queryByTestId("mark-all-read")).toBeNull();
  });

  it("empty list", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /me/notifications": ok(list([], 0)) }));
    render(<MyNotifications />);
    expect(await screen.findByTestId("notifications-empty")).toHaveTextContent("No notifications yet");
    expect(screen.queryByTestId("mark-all-read")).toBeNull();
    expect(posts()).toEqual([]);
  });

  it("the portal menu shows an unread badge, and the dashboard links to the notifications", async () => {
    setSession(STUDENT);
    const dash: DashboardDto = {
      counts: { totalCourses: 0, activeCourses: 0, completedCourses: 0, certificates: 0 },
      profile: { regNo: "VCS26-000123", fullName: "Sita Devi", email: "s@example.com", mobile: "9876543210", aadhaarMasked: "XXXX XXXX 1234" },
      unreadNotifications: 2,
    };
    fetchMock.mockImplementation(
      routeFetch({
        "GET /me/notifications": ok(list([], 2)),
        "GET /me/dashboard": ok(dash),
        "GET /me/exams": ok([]),
        "GET /me/certificates": ok([]),
      }),
    );
    render(
      <PortalShell>
        <DashboardOverview />
      </PortalShell>,
    );
    const banner = await screen.findByTestId("dashboard-unread");
    expect(banner).toHaveAttribute("href", "/dashboard/notifications");
    expect(banner).toHaveTextContent("You have 2 unread notifications");
    const badges = await screen.findAllByTestId("unread-badge");
    expect(badges.length).toBeGreaterThan(0);
    for (const b of badges) {
      expect(b).toHaveTextContent("2");
      expect(b.closest("a")).toHaveAttribute("href", "/dashboard/notifications");
    }
  });
});
