import type { AdmissionDetailDto } from "@vc/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCsrfCookie, errorResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { DETAIL, ok, routeFetch } from "@/components/admission/__tests__/fixtures";
import { resetSessionForTests } from "@/lib/session";
import { AdminAdmissionDetail } from "../AdminAdmissionDetail";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));

const fetchMock = vi.fn<typeof fetch>();

const WITH_ATTEMPT: AdmissionDetailDto = {
  ...DETAIL,
  status: "COMPLETED",
  attempt: {
    id: "att1",
    status: "SUBMITTED",
    startedAt: "2026-12-18T04:30:00.000Z",
    deadlineAt: "2026-12-18T04:45:00.000Z",
    submittedAt: "2026-12-18T04:40:00.000Z",
    score: 12,
    total: 20,
    percent: 60,
    grade: "B",
    passed: true,
  },
};
const resetCalls = () => fetchMock.mock.calls.filter(([u, i]) => String(u) === "/api/v1/admin/attempts/att1/reset" && i?.method === "POST");

describe("Admin: exam attempt on the admission detail", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    setCsrfCookie();
    resetSessionForTests();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
    document.body.style.overflow = "";
  });

  it("shows status, score, grade and dates; Reset exam attempt → confirm → POST reset → attempt gone", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/admissions/adm1": [ok(WITH_ATTEMPT), ok({ ...DETAIL, status: "APPROVED" })],
        "POST /admin/attempts/att1/reset": ok({ ok: true }),
      }),
    );
    const user = userEvent.setup();
    render(<AdminAdmissionDetail id="adm1" />);
    const panel = await screen.findByTestId("attempt-panel");
    expect(within(panel).getByTestId("attempt-status")).toHaveTextContent("Submitted");
    expect(within(panel).getByTestId("attempt-score")).toHaveTextContent("12 / 20 (60%)");
    expect(within(panel).getByTestId("attempt-grade")).toHaveTextContent("B");
    expect(within(panel).getByTestId("result-badge")).toHaveTextContent("Passed");
    expect(panel).toHaveTextContent("18 Dec 2026");

    await user.click(within(panel).getByRole("button", { name: "Reset exam attempt" }));
    const dialog = screen.getByRole("dialog", { name: "Reset exam attempt?" });
    expect(dialog).toHaveTextContent(/sit the exam again/i);
    expect(dialog).toHaveTextContent("Sita Devi");
    expect(resetCalls()).toHaveLength(0);
    await user.click(within(dialog).getByTestId("confirm-reset"));

    expect(await screen.findByText(/has been reset/i)).toBeInTheDocument();
    expect(resetCalls()).toHaveLength(1);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByTestId("attempt-none")).toHaveTextContent("not started the exam yet");
  });

  it("409 (certificate exists) explains why the attempt cannot be reset", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/admissions/adm1": ok(WITH_ATTEMPT),
        "POST /admin/attempts/att1/reset": () => errorResponse(409, "CONFLICT", "Certificate exists"),
      }),
    );
    const user = userEvent.setup();
    render(<AdminAdmissionDetail id="adm1" />);
    await user.click(await screen.findByRole("button", { name: "Reset exam attempt" }));
    await user.click(screen.getByTestId("confirm-reset"));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/certificate has already been issued/i);
    expect(screen.getByTestId("attempt-status")).toBeInTheDocument();
  });

  it("no attempt yet: no reset button", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/admissions/adm1": ok({ ...DETAIL, status: "APPROVED" }) }));
    render(<AdminAdmissionDetail id="adm1" />);
    expect(await screen.findByTestId("attempt-none")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reset exam attempt" })).toBeNull();
  });
});
