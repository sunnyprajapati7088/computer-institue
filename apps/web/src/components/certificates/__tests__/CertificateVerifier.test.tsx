import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MockLink } from "@/test/next-mocks";
import { jsonResponse } from "@/test/forms";
import { CertificateVerifier } from "../CertificateVerifier";

vi.mock("next/link", () => ({ default: MockLink }));

const fetchMock = vi.fn<typeof fetch>();

describe("CertificateVerifier", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("rejects a badly formatted ID without calling the API", async () => {
    const user = userEvent.setup();
    render(<CertificateVerifier />);
    await user.type(screen.getByLabelText(/certificate id/i), "ABC-123");
    await user.click(screen.getByRole("button", { name: /verify/i }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/certificate id/i)).toHaveAccessibleDescription(/VCS-2026-XXXXXX/);
  });

  it("shows a VALID certificate with student details (normalises to upper case)", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(200, {
        status: "VALID",
        certNo: "VCS-2026-7K3QX9",
        studentName: "Ravi Kumar",
        courseName: "DCA (Diploma in Computer Applications)",
        grade: "A",
        issuedOn: "2026-05-01",
      }),
    );
    const user = userEvent.setup();
    render(<CertificateVerifier />);
    await user.type(screen.getByLabelText(/certificate id/i), " vcs-2026-7k3qx9 ");
    await user.click(screen.getByRole("button", { name: /verify/i }));

    expect(await screen.findByText(/valid certificate/i)).toBeInTheDocument();
    expect(screen.getByText("Ravi Kumar")).toBeInTheDocument();
    expect(screen.getByText("1 May 2026")).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/certificates/verify/VCS-2026-7K3QX9");
  });

  it("verifies automatically from a QR link and shows REVOKED", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { status: "REVOKED", certNo: "VCS-2026-7K3QX9" }));
    render(<CertificateVerifier initialCertNo="VCS-2026-7K3QX9" />);
    expect(await screen.findByText(/has been revoked/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows NOT_FOUND", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { status: "NOT_FOUND" }));
    render(<CertificateVerifier initialCertNo="VCS-2026-ABCDEF" />);
    expect(await screen.findByText(/no certificate found/i)).toBeInTheDocument();
    expect(screen.getByText("VCS-2026-ABCDEF")).toBeInTheDocument();
  });

  it("checks ?id= from a QR link automatically (VALID: name, course, grade, issue date)", async () => {
    window.history.replaceState(null, "", "/certificate-verification?id=VCS-2026-7K3QX9");
    fetchMock.mockResolvedValue(
      jsonResponse(200, { status: "VALID", certNo: "VCS-2026-7K3QX9", studentName: "Sita Devi", courseName: "ADCA", grade: "A+", issuedOn: "2026-12-08" }),
    );
    render(<CertificateVerifier readUrl />);
    const result = await screen.findByTestId("verify-result");
    expect(result).toHaveAttribute("data-status", "VALID");
    expect(result).toHaveTextContent("Sita Devi");
    expect(result).toHaveTextContent("ADCA");
    expect(result).toHaveTextContent("A+");
    expect(result).toHaveTextContent("8 December 2026");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/certificates/verify/VCS-2026-7K3QX9");
    expect(screen.getByLabelText(/certificate id/i)).toHaveValue("VCS-2026-7K3QX9");
    window.history.replaceState(null, "", "/");
  });

  it("REVOKED says it is not valid; NOT_FOUND mentions the 7-day release", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { status: "REVOKED", certNo: "VCS-2026-7K3QX9" }));
    const { unmount } = render(<CertificateVerifier initialCertNo="VCS-2026-7K3QX9" />);
    const revoked = await screen.findByTestId("verify-result");
    expect(revoked).toHaveAttribute("data-status", "REVOKED");
    expect(revoked).toHaveTextContent(/not valid/i);
    unmount();

    fetchMock.mockResolvedValueOnce(jsonResponse(200, { status: "NOT_FOUND" }));
    render(<CertificateVerifier initialCertNo="VCS-2026-ABCDEF" />);
    const missing = await screen.findByTestId("verify-result");
    expect(missing).toHaveAttribute("data-status", "NOT_FOUND");
    expect(missing).toHaveTextContent(/7 days after the exam result/);
  });
});
