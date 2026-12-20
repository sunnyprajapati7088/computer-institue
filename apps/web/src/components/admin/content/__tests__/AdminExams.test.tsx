import type { AdminExamDto } from "@vc/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byName, clearCsrfCookie, setCsrfCookie } from "@/test/forms";
import { MockLink } from "@/test/next-mocks";
import { AdminExams } from "../AdminExams";
import { SLOW, callsTo, fail, jsonBody, ok, routeFetch } from "./helpers";

vi.mock("@/lib/navigation", () => ({ hardNavigate: vi.fn() }));
vi.mock("next/link", () => ({ default: MockLink }));

const fetchMock = vi.fn<typeof fetch>();

const TALLY: AdminExamDto = {
  id: "e1",
  courseSlug: "tally-prime",
  courseName: "Tally Prime",
  courseActive: true,
  durationMin: 15,
  questionCount: 20,
  passPercent: 40,
  isActive: true,
  activeQuestions: 35,
  totalQuestions: 40,
  attempts: 12,
};
const NEW: AdminExamDto = { ...TALLY, id: "e2", courseSlug: "advanced-excel", courseName: "Advanced Excel", activeQuestions: 0, totalQuestions: 0, attempts: 0 };

describe("Admin exams", SLOW, () => {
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

  it("one row per course with counts and settings; a warning badge for exams without active questions", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/exams": ok([TALLY, NEW]) }));
    render(<AdminExams />);
    const rows = await screen.findAllByTestId("exam-row");
    expect(rows.map((r) => r.getAttribute("data-course"))).toEqual(["tally-prime", "advanced-excel"]);
    expect(rows[0]).toHaveTextContent("35 / 40");
    expect(rows[0]).toHaveTextContent("15 min");
    expect(rows[0]).toHaveTextContent("Pass 40%");
    expect(within(rows[0]).queryByTestId("no-questions-badge")).toBeNull();
    expect(within(rows[1]).getByTestId("no-questions-badge")).toHaveTextContent("No active questions");
    expect(within(rows[1]).getByRole("link", { name: "Questions for Advanced Excel" })).toHaveAttribute("href", "/admin/exams/e2/questions");
    expect(screen.getByText(/1 exam has no active questions/)).toBeInTheDocument();
  });

  it("edit settings: validates ranges, says changes affect new attempts only, PATCHes examSettingsSchema", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/exams": ok([TALLY]),
        "PATCH /admin/exams/e1": (init) => new Response(JSON.stringify({ ...TALLY, ...jsonBody(init) }), { status: 200, headers: { "content-type": "application/json" } }),
      }),
    );
    const user = userEvent.setup();
    render(<AdminExams />);
    await user.click(await screen.findByRole("button", { name: "Edit exam settings for Tally Prime" }));
    const form = screen.getByTestId("exam-settings");
    expect(form).toHaveTextContent(/new attempts only/i);

    await user.clear(byName("durationMin"));
    await user.type(byName("durationMin"), "0");
    await user.clear(byName("passPercent"));
    await user.click(within(form).getByRole("button", { name: "Save settings" }));
    expect(callsTo(fetchMock, "PATCH", "/admin/exams/e1")).toHaveLength(0);
    expect(byName("durationMin")).toHaveAttribute("aria-invalid", "true");
    expect(byName("passPercent")).toHaveAccessibleDescription(/Pass mark is required/);

    await user.clear(byName("durationMin"));
    await user.type(byName("durationMin"), "30");
    await user.type(byName("passPercent"), "50");
    await user.clear(byName("questionCount"));
    await user.type(byName("questionCount"), "50");
    expect(within(form).getByTestId("exam-short-warning")).toHaveTextContent("Only 35 active questions");
    await user.click(within(form).getByRole("checkbox", { name: /Exam is open/ }));
    await user.click(within(form).getByRole("button", { name: "Save settings" }));

    expect(await screen.findByText(/have been saved\. They apply to new attempts/)).toBeInTheDocument();
    expect(jsonBody(callsTo(fetchMock, "PATCH", "/admin/exams/e1")[0][1])).toEqual({ durationMin: 30, questionCount: 50, passPercent: 50, isActive: false });
    expect(screen.getByTestId("exam-row")).toHaveTextContent("30 min");
    expect(screen.getByTestId("exam-row")).toHaveTextContent("Closed");
  });

  it("STAFF (403) sees the admin-only panel", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/exams": fail(403, "FORBIDDEN", "Forbidden") }));
    render(<AdminExams />);
    expect(await screen.findByTestId("admin-only-panel")).toBeInTheDocument();
  });
});
