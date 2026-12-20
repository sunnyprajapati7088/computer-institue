import type { AdminCourseDto } from "@vc/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byName, clearCsrfCookie, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { AdminCourses } from "../AdminCourses";
import { CourseForm, slugify } from "../CourseForm";
import { SLOW, callsTo, fail, jsonBody, ok, routeFetch } from "./helpers";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));

const fetchMock = vi.fn<typeof fetch>();

const TALLY: AdminCourseDto = {
  id: "c1",
  slug: "tally-prime",
  name: "Tally Prime",
  nameHi: "टैली प्राइम",
  category: "ACCOUNTING",
  durationMonths: 3,
  fee: 3500,
  popular: true,
  description: "Accounting with Tally Prime and GST.",
  syllabus: ["Company setup", "Vouchers"],
  isActive: true,
  sort: 10,
  examId: "e1",
  admissions: 12,
};
const OLD: AdminCourseDto = { ...TALLY, id: "c2", slug: "old-course", name: "Old Course", popular: false, isActive: false, admissions: 0 };

describe("Admin courses", SLOW, () => {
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

  it("lists courses with status in words, fee, duration and admissions; filters inactive", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/courses": ok([TALLY, OLD]) }));
    const user = userEvent.setup();
    render(<AdminCourses />);
    const rows = await screen.findAllByTestId("course-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute("data-slug", "tally-prime");
    expect(rows[0]).toHaveAttribute("data-active", "true");
    expect(rows[0]).toHaveTextContent("₹3,500");
    expect(rows[0]).toHaveTextContent("3 months");
    expect(rows[0]).toHaveTextContent("Popular");
    expect(rows[0]).toHaveTextContent("Active");
    expect(rows[1]).toHaveTextContent("Switched off");
    expect(screen.getByRole("region", { name: "Courses table" })).toHaveAttribute("tabindex", "0");

    await user.selectOptions(byName<HTMLSelectElement>("show"), "inactive");
    expect(screen.getAllByTestId("course-row")).toHaveLength(1);
    expect(screen.getByTestId("course-row")).toHaveAttribute("data-slug", "old-course");
  });

  it("STAFF (403) sees the admin-only panel", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/courses": fail(403, "FORBIDDEN", "Forbidden") }));
    render(<AdminCourses />);
    expect(await screen.findByTestId("admin-only-panel")).toHaveTextContent("Only administrators can open this page");
  });

  it("add course: validates on the client, suggests the slug from the name, posts courseSchema", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/courses": ok([TALLY]),
        "POST /admin/courses": (init) => {
          const b = jsonBody(init);
          return new Response(JSON.stringify({ ...TALLY, ...b, id: "c9", admissions: 0 }), { status: 201, headers: { "content-type": "application/json" } });
        },
      }),
    );
    const user = userEvent.setup();
    render(<AdminCourses />);
    await user.click(await screen.findByTestId("add-course"));
    const form = screen.getByTestId("course-form");

    await user.click(within(form).getByRole("button", { name: "Add course" }));
    expect(callsTo(fetchMock, "POST", "/admin/courses")).toHaveLength(0);
    expect(byName("name")).toHaveAttribute("aria-invalid", "true");
    expect(byName("category")).toHaveAccessibleDescription("Choose a category");
    expect(within(form).getByText("Fee is required (enter 0 for a free course)")).toBeInTheDocument();
    // The error is linked to its field.
    const nameErrorId = byName("name").getAttribute("aria-describedby");
    expect(nameErrorId && document.getElementById(nameErrorId.split(" ").pop()!)).toHaveTextContent(/at least 2 characters/);

    await user.type(byName("name"), "Advanced Excel 2026");
    expect(byName("slug")).toHaveValue("advanced-excel-2026");
    expect(form).toHaveTextContent("/courses/advanced-excel-2026");
    expect(form).toHaveTextContent(/cannot be changed later/i);
    await user.type(byName("nameHi"), "एडवांस्ड एक्सेल");
    await user.selectOptions(byName<HTMLSelectElement>("category"), "CERTIFICATE");
    await user.type(byName("durationMonths"), "2");
    await user.type(byName("fee"), "2500");
    await user.type(byName("description"), "Formulas, pivot tables and charts.");
    await user.type(byName("syllabus.0"), "Formulas");
    await user.click(within(form).getByRole("button", { name: "Add topic" }));
    await user.type(byName("syllabus.1"), "Pivot tables");
    await user.click(within(form).getByRole("button", { name: "Add topic" }));
    await user.click(within(form).getByRole("button", { name: "Add course" }));

    expect(await screen.findByText('Course "Advanced Excel 2026" has been added.')).toBeInTheDocument();
    const [[, init]] = callsTo(fetchMock, "POST", "/admin/courses");
    expect(jsonBody(init)).toMatchObject({
      slug: "advanced-excel-2026",
      category: "CERTIFICATE",
      durationMonths: 2,
      fee: 2500,
      syllabus: ["Formulas", "Pivot tables"], // the empty third line is dropped
      isActive: true,
    });
    expect(screen.getAllByTestId("course-row")).toHaveLength(2);
  });

  it("edit course: the slug is locked (shown, not editable, never sent) and PATCH goes to the slug", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/courses": ok([TALLY]),
        "PATCH /admin/courses/tally-prime": (init) => new Response(JSON.stringify({ ...TALLY, ...jsonBody(init) }), { status: 200, headers: { "content-type": "application/json" } }),
      }),
    );
    const user = userEvent.setup();
    render(<AdminCourses />);
    await user.click(await screen.findByRole("button", { name: "Edit Tally Prime" }));
    const form = screen.getByTestId("course-form");
    expect(form.querySelector('[name="slug"]')).toBeNull();
    expect(within(form).getByTestId("course-slug-locked")).toHaveTextContent("/courses/tally-prime");
    expect(within(form).getByTestId("course-slug-locked")).toHaveTextContent(/cannot be changed/i);
    expect(byName("syllabus.1")).toHaveValue("Vouchers");

    await user.clear(byName("fee"));
    await user.type(byName("fee"), "4000");
    await user.click(within(form).getByRole("button", { name: "Move topic 2 up" }));
    await user.click(within(form).getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText('Course "Tally Prime" has been saved.')).toBeInTheDocument();
    const [[, init]] = callsTo(fetchMock, "PATCH", "/admin/courses/tally-prime");
    const body = jsonBody(init);
    expect(body).not.toHaveProperty("slug");
    expect(body).toMatchObject({ fee: 4000, syllabus: ["Vouchers", "Company setup"] });
    expect(screen.getByTestId("course-row")).toHaveTextContent("₹4,000");
  });

  it("shows 409 and 422 server messages (422 field errors next to the field)", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/courses": ok([]),
        "POST /admin/courses": [
          fail(409, "CONFLICT", "A course with this web address already exists."),
          fail(422, "VALIDATION_FAILED", "Please correct the highlighted fields.", { description: "Description is too short" }),
        ],
      }),
    );
    const user = userEvent.setup();
    render(<CourseForm onClose={() => {}} onSaved={() => {}} />);
    await user.type(byName("name"), "MS Office");
    await user.type(byName("nameHi"), "एमएस ऑफिस");
    await user.selectOptions(byName<HTMLSelectElement>("category"), "BASIC");
    await user.type(byName("durationMonths"), "3");
    await user.type(byName("fee"), "0");
    await user.type(byName("description"), "Word, Excel and PowerPoint.");
    const submit = screen.getByRole("button", { name: "Add course" });
    await user.click(submit);
    expect(await screen.findByText("A course with this web address already exists.")).toBeInTheDocument();
    await user.click(submit);
    expect(await screen.findByText("Description is too short")).toBeInTheDocument();
    expect(byName("description")).toHaveAttribute("aria-invalid", "true");
  });

  it("switch off asks first and explains it hides the course from the site and new admissions", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/courses": ok([TALLY]),
        "PATCH /admin/courses/tally-prime": ok({ ...TALLY, isActive: false }),
      }),
    );
    const user = userEvent.setup();
    render(<AdminCourses />);
    await user.click(await screen.findByRole("button", { name: "Switch off Tally Prime" }));
    const dialog = screen.getByRole("dialog", { name: "Switch off Tally Prime?" });
    expect(dialog).toHaveTextContent(/hidden from the website and from new admissions/);
    expect(callsTo(fetchMock, "PATCH", "/admin/courses/tally-prime")).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "Switch off course" }));
    expect(await screen.findByText('"Tally Prime" has been switched off.')).toBeInTheDocument();
    expect(jsonBody(callsTo(fetchMock, "PATCH", "/admin/courses/tally-prime")[0][1])).toEqual({ isActive: false });
    expect(screen.getByTestId("course-row")).toHaveAttribute("data-active", "false");
  });

  it("slugify makes a web address", () => {
    expect(slugify("  Tally Prime (GST) 2026 ")).toBe("tally-prime-gst-2026");
  });
});
