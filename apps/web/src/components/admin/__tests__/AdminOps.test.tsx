import { STAMP_ORDER_FLOW, type AdminStampOrderDto, type StampOrderStatus } from "@vc/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ok, routeFetch } from "@/components/admission/__tests__/fixtures";
import { resetSessionForTests, setSession } from "@/lib/session";
import { byName, clearCsrfCookie, errorResponse, jsonResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { AdminNotifications } from "../ops/AdminNotifications";
import { AdminStampOrders, nextStatuses } from "../ops/AdminStampOrders";
import { AdminUsers, LAST_ADMIN_HELP } from "../ops/AdminUsers";
import { generatePassword } from "../ops/StaffPasswordField";
import { ADMIN_ME, ORDER, USERS, pageOf } from "./adminFixtures";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));
vi.mock("next/navigation", () => ({ usePathname: () => "/admin" }));

const fetchMock = vi.fn<typeof fetch>();
const writes = () => fetchMock.mock.calls.filter(([, init]) => init?.method && init.method !== "GET");

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockReset();
  navigation.hardNavigate.mockReset();
  setCsrfCookie();
  resetSessionForTests();
  setSession(ADMIN_ME);
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearCsrfCookie();
  localStorage.clear();
  document.body.style.overflow = "";
});

describe("Stamp orders", () => {
  beforeEach(() => window.history.replaceState(null, "", "/admin/stamp-orders"));

  it("nextStatuses follows STAMP_ORDER_FLOW", () => {
    for (const s of Object.keys(STAMP_ORDER_FLOW) as StampOrderStatus[]) expect(nextStatuses(s)).toEqual(STAMP_ORDER_FLOW[s]);
  });

  const actions = () => screen.queryAllByTestId("order-status-action").map((b) => b.getAttribute("data-to"));

  it("shows only allowed transitions, moves NEW → CONFIRMED, then offers READY / CANCELLED", async () => {
    const bodies: unknown[] = [];
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/stamp-orders": ok(pageOf([ORDER])),
        "PATCH /admin/stamp-orders/o1": (init) => {
          const b = JSON.parse(String(init?.body)) as Partial<AdminStampOrderDto>;
          bodies.push(b);
          return jsonResponse(200, { ...ORDER, ...b });
        },
      }),
    );
    const user = userEvent.setup();
    render(<AdminStampOrders />);
    const row = await screen.findByTestId("stamp-order-row");
    await user.click(within(row).getByTestId("stamp-order-view"));
    const dialog = screen.getByRole("dialog", { name: "Stamp order VCS/STM/2026/0001" });
    expect(within(dialog).getByTestId("reference-image")).toHaveAttribute("src", ORDER.referenceImageUrl);
    expect(actions()).toEqual(["CONFIRMED", "CANCELLED"]);

    await user.click(within(dialog).getByRole("button", { name: "Confirm order" }));
    expect(await within(dialog).findByText("Order VCS/STM/2026/0001 is now Confirmed.")).toBeInTheDocument();
    expect(bodies).toEqual([{ status: "CONFIRMED" }]);
    expect(actions()).toEqual(["READY", "CANCELLED"]);
    expect(within(screen.getByTestId("stamp-order-row")).getByTestId("stamp-order-status")).toHaveAttribute("data-status", "CONFIRMED");
  });

  it("cancelling asks first; delivered / cancelled orders have no actions", async () => {
    const bodies: unknown[] = [];
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/stamp-orders": ok(pageOf([{ ...ORDER, status: "READY" }])),
        "PATCH /admin/stamp-orders/o1": (init) => {
          const b = JSON.parse(String(init?.body));
          bodies.push(b);
          return jsonResponse(200, { ...ORDER, ...b });
        },
      }),
    );
    const user = userEvent.setup();
    render(<AdminStampOrders />);
    await user.click(await screen.findByTestId("stamp-order-view"));
    expect(actions()).toEqual(["DELIVERED", "CANCELLED"]);
    await user.click(screen.getByRole("button", { name: "Cancel order" }));
    expect(bodies).toEqual([]);
    await user.click(screen.getByTestId("confirm-action"));
    await screen.findByText("Order VCS/STM/2026/0001 is now Cancelled.");
    expect(bodies).toEqual([{ status: "CANCELLED" }]);
    expect(actions()).toEqual([]);
    expect(screen.getByText(/cannot change any more/)).toBeInTheDocument();
  });

  it("price: saves a number, refuses a bad one, shows a 409 from the API", async () => {
    const bodies: unknown[] = [];
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/stamp-orders": ok(pageOf([ORDER])),
        "PATCH /admin/stamp-orders/o1": [
          (init) => {
            bodies.push(JSON.parse(String(init?.body)));
            return jsonResponse(200, { ...ORDER, price: 350 });
          },
          () => errorResponse(409, "CONFLICT", "This order has already moved on."),
        ],
      }),
    );
    const user = userEvent.setup();
    render(<AdminStampOrders />);
    await user.click(await screen.findByTestId("stamp-order-view"));
    const dialog = screen.getByRole("dialog");
    await user.type(byName("price", dialog), "12.5");
    await user.click(within(dialog).getByTestId("save-price"));
    expect(within(dialog).getByText(/whole number of rupees/)).toBeInTheDocument();
    expect(bodies).toEqual([]);

    await user.clear(byName("price", dialog));
    await user.type(byName("price", dialog), "350");
    await user.click(within(dialog).getByTestId("save-price"));
    expect(await within(dialog).findByText("Price of order VCS/STM/2026/0001 set to ₹350.")).toBeInTheDocument();
    expect(bodies).toEqual([{ price: 350 }]);

    await user.click(within(dialog).getByRole("button", { name: "Confirm order" }));
    expect(await within(dialog).findByText("This order has already moved on.")).toBeInTheDocument();
  });
});

describe("Notifications (admin)", () => {
  beforeEach(() => window.history.replaceState(null, "", "/admin/notifications"));

  const history = pageOf([{ title: "Holiday", body: "Closed on Monday", audience: "ALL" as const, recipients: 40, sentAt: "2026-12-18T04:00:00.000Z" }]);

  it("sending to All asks for confirmation that it goes to every student, then sends and reloads the history", async () => {
    let body: unknown = null;
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/notifications": ok(history),
        "POST /admin/notifications": (init) => {
          body = JSON.parse(String(init?.body));
          return jsonResponse(201, { sent: 41 });
        },
      }),
    );
    const user = userEvent.setup();
    render(<AdminNotifications />);
    expect(await screen.findByTestId("notification-history-row")).toHaveTextContent("Holiday");
    const form = screen.getByTestId("notification-form");

    await user.click(within(form).getByRole("button", { name: /send notification/i }));
    expect(within(form).getByText(/Title must be at least 3/)).toBeInTheDocument();
    expect(byName("title", form)).toHaveFocus();

    await user.type(byName("title", form), "Exam on Friday");
    await user.type(byName("body", form), "Please come at 10 am.");
    await user.click(within(form).getByRole("button", { name: /send notification/i }));
    const dialog = screen.getByRole("dialog", { name: "Send to every student?" });
    expect(dialog).toHaveTextContent(/every verified student/);
    expect(writes()).toHaveLength(0);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(writes()).toHaveLength(0);

    await user.click(within(form).getByRole("button", { name: /send notification/i }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Yes, send to all students" }));
    expect(await screen.findByText("Notification sent to 41 students.")).toBeInTheDocument();
    expect(body).toEqual({ audience: "ALL", title: "Exam on Friday", body: "Please come at 10 am." });
    expect(writes()).toHaveLength(1);
    expect(byName("title", form)).toHaveValue("");
    await vi.waitFor(() => expect(fetchMock.mock.calls.filter(([u]) => String(u).startsWith("/api/v1/admin/notifications?")).length).toBe(2));
  });

  it("one student: needs a Reg No, sends without the confirm step, shows a 422 field error", async () => {
    const bodies: unknown[] = [];
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/notifications": ok(pageOf([])),
        "POST /admin/notifications": [
          (init) => {
            bodies.push(JSON.parse(String(init?.body)));
            return errorResponse(422, "VALIDATION_FAILED", "Invalid", { regNo: "No student has this Registration No" });
          },
          (init) => {
            bodies.push(JSON.parse(String(init?.body)));
            return jsonResponse(201, { sent: 1 });
          },
        ],
      }),
    );
    const user = userEvent.setup();
    render(<AdminNotifications />);
    expect(await screen.findByTestId("empty-state")).toBeInTheDocument();
    const form = screen.getByTestId("notification-form");
    await user.click(within(form).getByRole("radio", { name: /one student/i }));
    await user.type(byName("title", form), "Your fee");
    await user.type(byName("body", form), "Please pay the fee.");
    await user.click(within(form).getByRole("button", { name: /send notification/i }));
    expect(within(form).getByText("Enter the student's Registration No")).toBeInTheDocument();

    await user.type(byName("regNo", form), "vcs26-000999");
    await user.click(within(form).getByRole("button", { name: /send notification/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await within(form).findByText("No student has this Registration No")).toBeInTheDocument();
    expect(byName("regNo", form)).toHaveAttribute("aria-invalid", "true");

    await user.click(within(form).getByRole("button", { name: /send notification/i }));
    expect(await screen.findByText("Notification sent to 1 student.")).toBeInTheDocument();
    expect(bodies[1]).toEqual({ audience: "STUDENT", regNo: "VCS26-000999", title: "Your fee", body: "Please pay the fee." });
  });
});

describe("Staff users", () => {
  it("own row has no role / remove / reset actions; others do", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/users": ok(USERS) }));
    render(<AdminUsers />);
    const rows = await screen.findAllByTestId("user-row");
    const me = rows.find((r) => r.hasAttribute("data-me"))!;
    const other = rows.find((r) => !r.hasAttribute("data-me"))!;
    expect(within(me).queryByTestId("user-remove")).toBeNull();
    expect(within(me).queryByTestId("user-role-action")).toBeNull();
    expect(within(me).queryByTestId("user-reset-password")).toBeNull();
    expect(within(me).getByText("You")).toBeInTheDocument();
    expect(within(other).getByTestId("user-remove")).toBeInTheDocument();
    expect(within(other).getByTestId("user-role-action")).toHaveTextContent("Make administrator");
  });

  it("add staff member: password ≥ 12 with generate + show/hide; 409 email shown at the field", async () => {
    const bodies: Record<string, string>[] = [];
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/users": ok(USERS),
        "POST /admin/users": [
          () => errorResponse(409, "CONFLICT", "This email is already used"),
          (init) => {
            const b = JSON.parse(String(init?.body));
            bodies.push(b);
            return jsonResponse(201, { id: "u3", email: b.email, role: b.role, createdAt: "2026-12-19T00:00:00.000Z", locked: false, isMe: false });
          },
        ],
      }),
    );
    const user = userEvent.setup();
    render(<AdminUsers />);
    await screen.findAllByTestId("user-row");
    await user.click(screen.getByTestId("add-user"));
    const dialog = screen.getByRole("dialog", { name: "Add staff member" });
    await user.type(byName("email", dialog), "new@example.com");
    await user.type(byName("password", dialog), "short");
    await user.click(within(dialog).getByTestId("add-user-submit"));
    expect(within(dialog).getByText("Use at least 12 characters")).toBeInTheDocument();
    expect(writes()).toHaveLength(0);

    const pw = byName("password", dialog);
    expect(pw).toHaveAttribute("type", "password");
    await user.click(within(dialog).getByTestId("generate-password"));
    expect(pw).toHaveAttribute("type", "text");
    expect(pw.value.length).toBeGreaterThanOrEqual(12);
    await user.click(within(dialog).getByRole("button", { name: "Hide password" }));
    expect(pw).toHaveAttribute("type", "password");

    await user.click(within(dialog).getByTestId("add-user-submit"));
    expect(await within(dialog).findByText("This email is already used")).toBeInTheDocument();

    await user.selectOptions(byName<HTMLSelectElement>("role", dialog), "ADMIN");
    await user.click(within(dialog).getByTestId("add-user-submit"));
    expect(await screen.findByText(/new@example.com has been added as administrator/)).toBeInTheDocument();
    expect(bodies[0]).toMatchObject({ email: "new@example.com", role: "ADMIN" });
    expect(screen.getAllByTestId("user-row")).toHaveLength(3);
  });

  it("remove: confirm says permanent and ends sessions; a 409 explains the last-admin rule", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/users": ok(USERS),
        "DELETE /admin/users/u-staff": [() => errorResponse(409, "CONFLICT", "The last administrator cannot be removed."), () => jsonResponse(200, { ok: true })],
        "PATCH /admin/users/u-staff": () => errorResponse(409, "CONFLICT", "The last administrator cannot be demoted."),
      }),
    );
    const user = userEvent.setup();
    render(<AdminUsers />);
    const other = (await screen.findAllByTestId("user-row")).find((r) => !r.hasAttribute("data-me"))!;

    await user.click(within(other).getByTestId("user-role-action"));
    let dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByTestId("confirm-action"));
    expect(await within(dialog).findByText(new RegExp(LAST_ADMIN_HELP.slice(0, 40)))).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await user.click(within(other).getByTestId("user-remove"));
    dialog = screen.getByRole("dialog", { name: "Remove this staff member?" });
    expect(dialog).toHaveTextContent(/permanently/);
    expect(dialog).toHaveTextContent(/signed out of every device/);
    await user.click(within(dialog).getByTestId("confirm-action"));
    expect(await within(dialog).findByText(/The last administrator cannot be removed\..*at least one administrator/)).toBeInTheDocument();
    await user.click(within(dialog).getByTestId("confirm-action"));
    expect(await screen.findByText("staff@example.com has been removed.")).toBeInTheDocument();
    expect(screen.getAllByTestId("user-row")).toHaveLength(1);
  });

  it("generatePassword gives 16 characters", () => {
    expect(generatePassword()).toHaveLength(16);
    expect(generatePassword()).not.toBe(generatePassword());
  });
});
