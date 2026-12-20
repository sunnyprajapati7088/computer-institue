import type { AdminJansevaServiceDto, AdminStampTypeDto } from "@vc/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byName, clearCsrfCookie, setCsrfCookie } from "@/test/forms";
import { MockLink } from "@/test/next-mocks";
import { AdminJanseva } from "../AdminJanseva";
import { AdminStampTypes } from "../AdminStampTypes";
import { SLOW, callsTo, fail, jsonBody, ok, routeFetch } from "./helpers";

vi.mock("@/lib/navigation", () => ({ hardNavigate: vi.fn() }));
vi.mock("next/link", () => ({ default: MockLink }));

const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const svc = (over: Partial<AdminJansevaServiceDto>): AdminJansevaServiceDto => ({
  id: "s1",
  slug: "income-certificate",
  group: "certificates",
  groupName: "Certificates",
  groupNameHi: "प्रमाण पत्र",
  name: "Income Certificate",
  description: "Apply for an income certificate.",
  sort: 10,
  isActive: true,
  ...over,
});
const STAMP: AdminStampTypeDto = { id: "t1", name: "Self-inking stamp", size: "38 × 14 mm", price: 350, description: "Ready in a day.", sort: 1, isActive: true };

describe("Admin Janseva services and stamp types", SLOW, () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    setCsrfCookie();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
    document.body.style.overflow = "";
  });

  it("Janseva: grouped lists; add a service to an existing group; switch one off", async () => {
    const pan = svc({ id: "s2", slug: "pan-card", group: "id", groupName: "ID cards", groupNameHi: "पहचान पत्र", name: "PAN Card", sort: 5 });
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/janseva-services": ok([svc({}), pan]),
        "POST /admin/janseva-services": (init) => json({ ...svc({}), ...jsonBody(init), id: "s9" }, 201),
        "PATCH /admin/janseva-services/s1": ok(svc({ isActive: false })),
      }),
    );
    const user = userEvent.setup();
    render(<AdminJanseva />);
    const id = await screen.findByRole("region", { name: "ID cards services" });
    expect(within(id).getByTestId("janseva-row")).toHaveAttribute("data-slug", "pan-card");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["ID cards पहचान पत्र", "Certificates प्रमाण पत्र"]);

    await user.click(screen.getByTestId("add-janseva"));
    const form = screen.getByTestId("janseva-form");
    await user.selectOptions(byName<HTMLSelectElement>("groupChoice", form), "certificates");
    await user.type(byName("name", form), "Caste Certificate");
    expect(byName("slug", form)).toHaveValue("caste-certificate");
    await user.type(byName("description", form), "Apply online.");
    await user.click(within(form).getByRole("button", { name: "Add service" }));
    expect(await screen.findByText('"Caste Certificate" has been added.')).toBeInTheDocument();
    expect(jsonBody(callsTo(fetchMock, "POST", "/admin/janseva-services")[0][1])).toMatchObject({
      slug: "caste-certificate",
      group: "certificates",
      groupName: "Certificates",
      groupNameHi: "प्रमाण पत्र",
      sort: 0,
      isActive: true,
    });

    await user.click(screen.getByRole("button", { name: "Switch off Income Certificate" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Switch off" }));
    expect(await screen.findByText('"Income Certificate" has been switched off.')).toBeInTheDocument();
    expect(screen.getAllByTestId("janseva-row").find((r) => r.getAttribute("data-slug") === "income-certificate")).toHaveAttribute("data-active", "false");
  });

  it("stamp types: validation, 409 duplicate name message, edit price", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/stamp-types": ok([STAMP]),
        "POST /admin/stamp-types": fail(409, "CONFLICT", "A stamp type with this name already exists."),
        "PATCH /admin/stamp-types/t1": (init) => json({ ...STAMP, ...jsonBody(init) }),
      }),
    );
    const user = userEvent.setup();
    render(<AdminStampTypes />);
    const row = await screen.findByTestId("stamp-type-row");
    expect(row).toHaveTextContent("₹350");

    await user.click(screen.getByTestId("add-stamp-type"));
    let form = screen.getByTestId("stamp-type-form");
    await user.click(within(form).getByRole("button", { name: "Add stamp type" }));
    expect(byName("price", form)).toHaveAccessibleDescription("Price is required");
    await user.type(byName("name", form), "Self-inking stamp");
    await user.type(byName("size", form), "38 mm");
    await user.type(byName("price", form), "300");
    await user.type(byName("description", form), "Duplicate.");
    await user.click(within(form).getByRole("button", { name: "Add stamp type" }));
    expect(await within(form).findByText("A stamp type with this name already exists.")).toBeInTheDocument();
    await user.click(within(form).getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("button", { name: "Edit Self-inking stamp" }));
    form = screen.getByTestId("stamp-type-form");
    await user.clear(byName("price", form));
    await user.type(byName("price", form), "400");
    await user.click(within(form).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText('"Self-inking stamp" has been saved.')).toBeInTheDocument();
    expect(screen.getByTestId("stamp-type-row")).toHaveTextContent("₹400");
  });

  it("STAFF (403) sees the admin-only panel on both pages", async () => {
    fetchMock.mockImplementation(
      routeFetch({ "GET /admin/janseva-services": fail(403, "FORBIDDEN", "Forbidden"), "GET /admin/stamp-types": fail(403, "FORBIDDEN", "Forbidden") }),
    );
    const { unmount } = render(<AdminJanseva />);
    expect(await screen.findByTestId("admin-only-panel")).toBeInTheDocument();
    unmount();
    render(<AdminStampTypes />);
    expect(await screen.findByTestId("admin-only-panel")).toBeInTheDocument();
  });
});
