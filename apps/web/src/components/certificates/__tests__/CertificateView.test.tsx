import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCsrfCookie, errorResponse, jsonResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { routeFetch } from "@/components/admission/__tests__/fixtures";
import { resetSessionForTests } from "@/lib/session";
import { CertificateView } from "../CertificateView";
import { CERT_DETAIL } from "./fixtures";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));

const fetchMock = vi.fn<typeof fetch>();
const calls = (method: string, path: string) =>
  fetchMock.mock.calls.filter(([u, i]) => String(u) === `/api/v1${path}` && (i?.method ?? "GET") === method);

describe("Certificate page", () => {
  let clickSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    setCsrfCookie();
    resetSessionForTests();
    URL.createObjectURL = vi.fn(() => "blob:cert");
    URL.revokeObjectURL = vi.fn();
    clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
    clickSpy.mockRestore();
  });

  it("403 (pending) shows the server's message and no certificate", async () => {
    fetchMock.mockImplementation(
      routeFetch({ "GET /me/certificates/c2": () => errorResponse(403, "FORBIDDEN", "Your certificate will be available on 25 Dec 2026.") }),
    );
    render(<CertificateView id="c2" />);
    expect(await screen.findByText("Your certificate will be available on 25 Dec 2026.")).toBeInTheDocument();
    expect(screen.getByTestId("certificate-unavailable")).toBeInTheDocument();
    expect(screen.queryByTestId("certificate-view")).toBeNull();
    expect(screen.queryByTestId("download-pdf")).toBeNull();
  });

  it("404 says Certificate not found", async () => {
    fetchMock.mockImplementation(routeFetch({}));
    render(<CertificateView id="nope" />);
    expect(await screen.findByText("Certificate not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /my certificates/i })).toHaveAttribute("href", "/dashboard/certificates");
  });

  it("AVAILABLE: renders everything on the certificate, the QR with the verify URL, and landscape print CSS", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /me/certificates/c1": () => jsonResponse(200, CERT_DETAIL) }));
    render(<CertificateView id="c1" />);
    const view = await screen.findByTestId("certificate-view");
    expect(within(view).getByRole("heading", { level: 1, name: "Certificate of Completion" })).toBeInTheDocument();
    expect(view).toHaveTextContent("प्रमाण पत्र");
    expect(view).toHaveTextContent(/vishal computers/i);
    expect(within(view).getByTestId("certificate-student-name")).toHaveTextContent("Sita Devi");
    expect(within(view).getByTestId("certificate-father-name")).toHaveTextContent("Ram Lal");
    expect(within(view).getByTestId("certificate-reg-no")).toHaveTextContent("VCS26-000123");
    expect(within(view).getByTestId("certificate-course")).toHaveTextContent("ADCA");
    expect(within(view).getByTestId("certificate-course")).toHaveTextContent("एडीसीए");
    expect(view).toHaveTextContent("12 Months");
    expect(within(view).getByTestId("certificate-marks")).toHaveTextContent("18/20");
    expect(within(view).getByTestId("certificate-percent")).toHaveTextContent("90%");
    expect(within(view).getByTestId("certificate-grade")).toHaveTextContent("A");
    expect(within(view).getByTestId("certificate-id")).toHaveTextContent("VCS-2026-7K3QX9");
    expect(within(view).getByTestId("certificate-issued-on")).toHaveTextContent("8 Dec 2026");
    expect(within(view).getByAltText("Photo of Sita Devi")).toHaveAttribute("src", CERT_DETAIL.student.photoUrl);
    expect(within(view).getByText("Authorised Signatory")).toBeInTheDocument();
    expect(within(view).getByTestId("certificate-seal")).toBeInTheDocument();

    const qr = within(view).getByRole("img", { name: "QR code to verify certificate VCS-2026-7K3QX9" });
    expect(qr).toHaveAttribute("data-testid", "certificate-qr");
    expect(qr).toHaveAttribute("data-verify-url", CERT_DETAIL.verifyUrl);
    expect(qr.querySelector("path")?.getAttribute("d")).toMatch(/^M\d+ \d+h1v1h-1z/);
    expect(within(view).getByTestId("certificate-verify-url")).toHaveTextContent(CERT_DETAIL.verifyUrl);

    expect(document.querySelector("style")?.textContent).toContain("A4 landscape");
    expect(screen.getByRole("button", { name: "Print / Save as PDF" })).toHaveAttribute("data-testid", "print-certificate");
    expect(screen.getByRole("button", { name: "Download PDF" })).toHaveAttribute("data-testid", "download-pdf");
    expect(screen.getByRole("button", { name: "Email me" })).toHaveAttribute("data-testid", "email-certificate");
  });

  it("Print calls window.print", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    fetchMock.mockImplementation(routeFetch({ "GET /me/certificates/c1": () => jsonResponse(200, CERT_DETAIL) }));
    const user = userEvent.setup();
    render(<CertificateView id="c1" />);
    await user.click(await screen.findByTestId("print-certificate"));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("Download PDF saves the blob as <certNo>.pdf", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /me/certificates/c1": () => jsonResponse(200, CERT_DETAIL),
        "GET /me/certificates/c1/pdf": () => new Response("%PDF-1.7", { status: 200, headers: { "content-type": "application/pdf" } }),
      }),
    );
    const user = userEvent.setup();
    render(<CertificateView id="c1" />);
    await user.click(await screen.findByTestId("download-pdf"));
    expect(await screen.findByText(/has been downloaded/i)).toBeInTheDocument();
    expect(calls("GET", "/me/certificates/c1/pdf")).toHaveLength(1);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    const anchor = clickSpy.mock.instances[0] as unknown as HTMLAnchorElement;
    expect(anchor.download).toBe("VCS-2026-7K3QX9.pdf");
    expect(anchor.getAttribute("href")).toBe("blob:cert");
  });

  it("Download PDF 409 shows the server's message (use Print / Save as PDF)", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /me/certificates/c1": () => jsonResponse(200, CERT_DETAIL),
        "GET /me/certificates/c1/pdf": () => errorResponse(409, "CONFLICT", "Please use Print / Save as PDF on the certificate page."),
      }),
    );
    const user = userEvent.setup();
    render(<CertificateView id="c1" />);
    await user.click(await screen.findByTestId("download-pdf"));
    const notice = screen.getByTestId("certificate-notice");
    expect(await within(notice).findByText("Please use Print / Save as PDF on the certificate page.")).toBeInTheDocument();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(screen.getByTestId("download-pdf")).toBeEnabled();
  });

  it("Email me: POST with CSRF → Sent to your email address.", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /me/certificates/c1": () => jsonResponse(200, CERT_DETAIL),
        "POST /me/certificates/c1/email": () => jsonResponse(200, { ok: true }),
      }),
    );
    const user = userEvent.setup();
    render(<CertificateView id="c1" />);
    await user.click(await screen.findByTestId("email-certificate"));
    expect(await screen.findByText("Sent to your email address.")).toBeInTheDocument();
    const [post] = calls("POST", "/me/certificates/c1/email");
    expect(new Headers(post[1]?.headers).get("x-csrf-token")).toBe("test-token");
  });

  it("Email me 429 shows the wait message", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /me/certificates/c1": () => jsonResponse(200, CERT_DETAIL),
        "POST /me/certificates/c1/email": () =>
          errorResponse(429, "RATE_LIMITED", "You can email your certificate 3 times an hour.", undefined, { "retry-after": "1200" }),
      }),
    );
    const user = userEvent.setup();
    render(<CertificateView id="c1" />);
    await user.click(await screen.findByTestId("email-certificate"));
    expect(await screen.findByText(/3 times an hour\. You can try again in about 20 minutes\./)).toBeInTheDocument();
  });

  it("Email me 409 shows the server's message", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /me/certificates/c1": () => jsonResponse(200, CERT_DETAIL),
        "POST /me/certificates/c1/email": () => errorResponse(409, "CONFLICT", "Please use Print / Save as PDF on the certificate page."),
      }),
    );
    const user = userEvent.setup();
    render(<CertificateView id="c1" />);
    await user.click(await screen.findByTestId("email-certificate"));
    expect(await screen.findByText("Please use Print / Save as PDF on the certificate page.")).toBeInTheDocument();
  });

  it("no double send: buttons are disabled while the email is being sent", async () => {
    let release!: (r: Response) => void;
    fetchMock.mockImplementation(
      routeFetch({
        "GET /me/certificates/c1": () => jsonResponse(200, CERT_DETAIL),
        "POST /me/certificates/c1/email": () => new Promise<Response>((r) => (release = r)),
      }),
    );
    const user = userEvent.setup();
    render(<CertificateView id="c1" />);
    const btn = await screen.findByTestId("email-certificate");
    await user.click(btn);
    expect(btn).toBeDisabled();
    expect(btn).toHaveTextContent("Sending…");
    expect(screen.getByTestId("download-pdf")).toBeDisabled();
    expect(screen.getByTestId("print-certificate")).toBeDisabled();
    await user.click(btn);
    await vi.waitFor(() => expect(calls("POST", "/me/certificates/c1/email")).toHaveLength(1));
    await act(async () => release(jsonResponse(200, { ok: true })));
    expect(await screen.findByText("Sent to your email address.")).toBeInTheDocument();
    expect(calls("POST", "/me/certificates/c1/email")).toHaveLength(1);
    expect(btn).toBeEnabled();
  });
});
