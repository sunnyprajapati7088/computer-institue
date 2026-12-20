import type { ResultDto } from "@vc/shared";
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockImage, MockLink } from "@/test/next-mocks";
import { ok, routeFetch } from "@/components/admission/__tests__/fixtures";
import { ExamResultView } from "@/components/exam/ExamResultView";
import { DashboardOverview } from "@/components/portal/DashboardOverview";
import { PORTAL_NAV, PORTAL_ROUTES } from "@/lib/nav";
import { resetSessionForTests } from "@/lib/session";
import { CERT_AVAILABLE, CERT_PENDING } from "./fixtures";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));

const fetchMock = vi.fn<typeof fetch>();

const PASSED: ResultDto = {
  attemptId: "att2",
  courseSlug: "dca",
  courseName: "DCA",
  score: 13,
  total: 20,
  percent: 65,
  grade: "B",
  passed: true,
  passPercent: 40,
  status: "SUBMITTED",
  submittedAt: "2026-12-18T06:00:00.000Z",
};

describe("Certificate links in the portal", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    resetSessionForTests();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("My Certificates is enabled in the portal menu", () => {
    const item = PORTAL_NAV.find((n) => n.href === "/dashboard/certificates");
    expect(item?.soon).toBeUndefined();
    expect(PORTAL_ROUTES).toContain("/dashboard/certificates");
  });

  it("passed result shows the certificate's real release date and links to My Certificates", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /me/certificates": ok([CERT_AVAILABLE, CERT_PENDING]) }));
    render(<ExamResultView result={PASSED} focusOnMount={false} />);
    expect(await screen.findByTestId("result-certificate-date")).toHaveTextContent("25 Dec 2026");
    const box = screen.getByTestId("result-certificate");
    expect(box).toHaveAttribute("data-status", "PENDING");
    expect(within(box).getByRole("link", { name: "My Certificates" })).toHaveAttribute("href", "/dashboard/certificates");
  });

  it("dashboard: certificates counter links to My Certificates; card shows the latest available certificate", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /me/dashboard": ok({
          profile: { regNo: "VCS26-000123", fullName: "Sita Devi", email: "s@example.com", mobile: "9876543210", aadhaarMasked: "XXXX XXXX 1234" },
          counts: { totalCourses: 2, activeCourses: 0, completedCourses: 2, certificates: 1 },
        }),
        "GET /me/exams": ok([]),
        "GET /me/certificates": ok([CERT_PENDING, CERT_AVAILABLE]),
      }),
    );
    render(<DashboardOverview />);
    expect(await screen.findByTestId("count-certificates-link")).toHaveAttribute("href", "/dashboard/certificates");
    const card = await screen.findByTestId("certificate-overview");
    await vi.waitFor(() => expect(card).toHaveAttribute("data-status", "AVAILABLE"));
    expect(within(card).getByRole("link", { name: /view certificate/i })).toHaveAttribute("href", "/dashboard/certificates/c1");
  });
});
