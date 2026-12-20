import type { AdmissionDetailDto, CertificateDto } from "@vc/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCsrfCookie, errorResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { DETAIL, ok, routeFetch } from "@/components/admission/__tests__/fixtures";
import { CERT_AVAILABLE } from "@/components/certificates/__tests__/fixtures";
import { resetSessionForTests } from "@/lib/session";
import { AdminAdmissionDetail } from "../AdminAdmissionDetail";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));

const fetchMock = vi.fn<typeof fetch>();

const REVOKED: CertificateDto = { ...CERT_AVAILABLE, status: "REVOKED", available: false, revokedAt: "2026-12-19T05:00:00.000Z", revokeReason: "Wrong name" };
const withCert = (certificate: CertificateDto): AdmissionDetailDto => ({ ...DETAIL, status: "COMPLETED", certificate });
const posts = (path: string) => fetchMock.mock.calls.filter(([u, i]) => String(u) === `/api/v1${path}` && i?.method === "POST");

describe("Admin: certificate on the admission detail", () => {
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

  it("no certificate: no panel", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/admissions/adm1": ok({ ...DETAIL, status: "APPROVED" }) }));
    render(<AdminAdmissionDetail id="adm1" />);
    await screen.findByTestId("attempt-panel");
    expect(screen.queryByTestId("certificate-panel")).toBeNull();
  });

  it("revoke: reason is required (min 3) → POST revoke with the reason → panel shows Revoked + reason", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/admissions/adm1": ok(withCert(CERT_AVAILABLE)),
        "POST /admin/certificates/c1/revoke": ok(REVOKED),
      }),
    );
    const user = userEvent.setup();
    render(<AdminAdmissionDetail id="adm1" />);
    const panel = await screen.findByTestId("certificate-panel");
    expect(panel).toHaveTextContent("VCS-2026-7K3QX9");
    expect(within(panel).getByTestId("certificate-status")).toHaveTextContent("Available");
    expect(panel).toHaveTextContent("8 Dec 2026");

    await user.click(within(panel).getByTestId("revoke-certificate"));
    const dialog = screen.getByRole("dialog", { name: "Revoke certificate?" });
    const reason = within(dialog).getByLabelText(/reason/i);
    expect(reason).toHaveFocus();
    await user.type(reason, "ab");
    await user.click(within(dialog).getByTestId("confirm-revoke"));
    expect(reason).toHaveAttribute("aria-invalid", "true");
    expect(dialog).toHaveTextContent("Please give a reason");
    expect(posts("/admin/certificates/c1/revoke")).toHaveLength(0);

    await user.clear(reason);
    await user.type(reason, "Wrong name");
    await user.click(within(dialog).getByTestId("confirm-revoke"));
    expect(await screen.findByText(/has been revoked/i)).toBeInTheDocument();
    expect(posts("/admin/certificates/c1/revoke")).toHaveLength(1);
    expect(JSON.parse(String(posts("/admin/certificates/c1/revoke")[0][1]?.body))).toEqual({ reason: "Wrong name" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("certificate-panel")).toHaveAttribute("data-status", "REVOKED");
    expect(screen.getByTestId("admin-certificate-reason")).toHaveTextContent("Wrong name");
    expect(screen.getByTestId("restore-certificate")).toBeInTheDocument();
  });

  it("revoke 409 shows the message and reloads", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/admissions/adm1": [ok(withCert(CERT_AVAILABLE)), ok(withCert(REVOKED))],
        "POST /admin/certificates/c1/revoke": () => errorResponse(409, "CONFLICT", "This certificate is already revoked."),
      }),
    );
    const user = userEvent.setup();
    render(<AdminAdmissionDetail id="adm1" />);
    await user.click(await screen.findByTestId("revoke-certificate"));
    await user.type(screen.getByLabelText(/reason/i), "Duplicate");
    await user.click(screen.getByTestId("confirm-revoke"));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("This certificate is already revoked.");
    await vi.waitFor(() => expect(fetchMock.mock.calls.filter(([u]) => String(u) === "/api/v1/admin/admissions/adm1")).toHaveLength(2));
  });

  it("restore: confirm → POST restore → Available again", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/admissions/adm1": ok(withCert(REVOKED)),
        "POST /admin/certificates/c1/restore": ok(CERT_AVAILABLE),
      }),
    );
    const user = userEvent.setup();
    render(<AdminAdmissionDetail id="adm1" />);
    const panel = await screen.findByTestId("certificate-panel");
    expect(within(panel).getByTestId("certificate-status")).toHaveTextContent("Revoked");
    expect(within(panel).queryByTestId("revoke-certificate")).toBeNull();
    await user.click(within(panel).getByTestId("restore-certificate"));
    const dialog = screen.getByRole("dialog", { name: "Restore certificate?" });
    expect(dialog).toHaveTextContent("Sita Devi");
    expect(posts("/admin/certificates/c1/restore")).toHaveLength(0);
    await user.click(within(dialog).getByTestId("confirm-restore"));
    expect(await screen.findByText(/has been restored/i)).toBeInTheDocument();
    expect(posts("/admin/certificates/c1/restore")).toHaveLength(1);
    expect(screen.getByTestId("certificate-panel")).toHaveAttribute("data-status", "AVAILABLE");
    expect(screen.getByTestId("revoke-certificate")).toBeInTheDocument();
  });
});
