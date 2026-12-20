import type { DashboardDto } from "@vc/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCsrfCookie, errorResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { ok, routeFetch } from "@/components/admission/__tests__/fixtures";
import { DashboardOverview } from "@/components/portal/DashboardOverview";
import { resetSessionForTests } from "@/lib/session";
import { MyExams } from "../MyExams";
import { MyResults } from "../MyResults";
import { RESULT, attempt, exam } from "./fixtures";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/dashboard/exams" }));

const fetchMock = vi.fn<typeof fetch>();

describe("Online Examination list, results and dashboard card", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    router.push.mockReset();
    setCsrfCookie();
    resetSessionForTests();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
    document.body.style.overflow = "";
  });

  it("one card per exam state; Start exam → rules dialog → POST start → runner", async () => {
    const future = new Date(Date.now() + 10 * 60_000).toISOString();
    fetchMock.mockImplementation(
      routeFetch({
        "GET /me/exams": ok([
          exam(),
          exam({ examId: "ex2", admissionId: "adm2", courseName: "Tally Prime", state: "IN_PROGRESS", attemptId: "att9", deadlineAt: future }),
          exam({ examId: "ex3", admissionId: "adm3", courseName: "ADCA", state: "FINISHED", attemptId: "att8", result: { ...RESULT, courseName: "ADCA" } }),
          exam({ examId: "ex4", admissionId: "adm4", courseName: "CCC", state: "UNAVAILABLE" }),
        ]),
        "POST /me/exams/ex1/attempts": ok(attempt(), 201),
      }),
    );
    const user = userEvent.setup();
    render(<MyExams />);
    const cards = await screen.findAllByTestId("exam-card");
    expect(cards.map((c) => c.getAttribute("data-state"))).toEqual(["AVAILABLE", "IN_PROGRESS", "FINISHED", "UNAVAILABLE"]);
    expect(cards[0]).toHaveTextContent("VCS/ADM/2026/0001");
    expect(cards[0]).toHaveTextContent("15 min");
    expect(cards[0]).toHaveTextContent("20");
    expect(cards[0]).toHaveTextContent("40%");
    expect(within(cards[1]).getByRole("link", { name: /continue exam/i })).toHaveAttribute("href", "/dashboard/exams/attempt/att9");
    expect(await within(cards[1]).findByTestId("exam-time-left")).toHaveTextContent("About 10 minutes left");
    expect(within(cards[2]).getByTestId("result-badge")).toHaveTextContent("Passed");
    expect(cards[2]).toHaveTextContent("2 / 3");
    expect(cards[2]).toHaveTextContent("66.67%");
    expect(within(cards[2]).getByRole("link", { name: /view results/i })).toHaveAttribute("href", "/dashboard/results");
    expect(cards[3]).toHaveTextContent("Exam not available yet");

    await user.click(within(cards[0]).getByRole("button", { name: /start exam/i }));
    const dialog = screen.getByRole("dialog", { name: "Start the exam?" });
    const rules = within(dialog).getByTestId("exam-rules");
    expect(rules).toHaveTextContent("15 minutes");
    expect(rules).toHaveTextContent("20 multiple-choice questions");
    expect(rules).toHaveTextContent("Pass mark: 40%");
    expect(rules).toHaveTextContent("One attempt only");
    expect(rules).toHaveTextContent("timer keeps running");
    expect(rules).toHaveTextContent("saved automatically");
    expect(fetchMock.mock.calls.some(([, i]) => i?.method === "POST")).toBe(false);

    await user.click(within(dialog).getByTestId("confirm-start"));
    await vi.waitFor(() => expect(router.push).toHaveBeenCalledWith("/dashboard/exams/attempt/att1"));
    expect(fetchMock.mock.calls.filter(([, i]) => i?.method === "POST")).toHaveLength(1);
  });

  it("start → 409 shows a message and refreshes the list", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /me/exams": ok([exam()]),
        "POST /me/exams/ex1/attempts": () => errorResponse(409, "CONFLICT", "Already finished"),
      }),
    );
    const user = userEvent.setup();
    render(<MyExams />);
    await user.click(await screen.findByRole("button", { name: /start exam/i }));
    await user.click(screen.getByTestId("confirm-start"));
    expect(await screen.findByText(/can no longer be started/i)).toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(fetchMock.mock.calls.filter(([u]) => String(u) === "/api/v1/me/exams")).toHaveLength(2));
  });

  it("empty state explains the approved admission and links to My Admission", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /me/exams": ok([]) }));
    render(<MyExams />);
    const empty = await screen.findByTestId("exams-empty");
    expect(empty).toHaveTextContent(/approved your admission/i);
    expect(within(empty).getByRole("link", { name: /my admission/i })).toHaveAttribute("href", "/dashboard/admission");
  });

  it("results table lists ResultDto rows; empty state", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /me/results": ok([RESULT, { ...RESULT, attemptId: "a2", courseName: "Tally Prime", passed: false, percent: 20, score: 1, total: 5, grade: "F", status: "EXPIRED" }]),
      }),
    );
    render(<MyResults />);
    const rows = await screen.findAllByTestId("result-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("DCA");
    expect(rows[0]).toHaveTextContent("18 Dec 2026");
    expect(rows[0]).toHaveTextContent("2 / 3");
    expect(rows[0]).toHaveTextContent("66.67%");
    expect(rows[0]).toHaveTextContent("B");
    expect(within(rows[0]).getByTestId("result-badge")).toHaveTextContent("Passed");
    expect(within(rows[1]).getByTestId("result-badge")).toHaveTextContent("Failed");
    expect(rows[1]).toHaveTextContent("Time ran out");
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Course", "Date", "Score", "Percentage", "Grade", "Result"]);
  });

  it("results empty state", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /me/results": ok([]) }));
    render(<MyResults />);
    expect(await screen.findByTestId("results-empty")).toHaveTextContent("No results yet");
  });

  it("dashboard card shows the next exam, else the latest result", async () => {
    const DASH: DashboardDto = {
      counts: { totalCourses: 1, activeCourses: 1, completedCourses: 0, certificates: 0 },
      profile: { regNo: "VCS26-000123", fullName: "Sita Devi", email: "s@example.com", mobile: "9876543210", aadhaarMasked: "XXXX XXXX 1234" },
      unreadNotifications: 0,
    };
    fetchMock.mockImplementation(routeFetch({ "GET /me/dashboard": ok(DASH), "GET /me/exams": [ok([exam()]), ok([exam({ state: "FINISHED", result: RESULT })])] }));
    const { unmount } = render(<DashboardOverview />);
    const card = await screen.findByTestId("exam-overview");
    expect(await within(card).findByRole("link", { name: /go to exam/i })).toHaveAttribute("href", "/dashboard/exams");
    expect(card).toHaveTextContent("DCA");
    unmount();

    render(<DashboardOverview />);
    const card2 = await screen.findByTestId("exam-overview");
    expect(await within(card2).findByText("Latest result: DCA")).toBeInTheDocument();
    expect(within(card2).getByTestId("result-badge")).toHaveTextContent("Passed");
  });
});
