import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test/forms";
import { MockLink } from "@/test/next-mocks";
import { resetSessionForTests } from "@/lib/session";
import { MyCertificates } from "../MyCertificates";
import { CERT_AVAILABLE, CERT_PENDING, CERT_REVOKED } from "./fixtures";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));

const fetchMock = vi.fn<typeof fetch>();

describe("My Certificates", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    resetSessionForTests();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("empty: explains the 7-day release and links to the exams", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, []));
    render(<MyCertificates />);
    expect(screen.getByRole("heading", { level: 1, name: "My Certificates" })).toBeInTheDocument();
    const empty = await screen.findByTestId("certificates-empty");
    expect(empty).toHaveTextContent(/7 days after/);
    expect(within(empty).getByRole("link", { name: /online examination/i })).toHaveAttribute("href", "/dashboard/exams");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/me/certificates");
  });

  it("one card per certificate: AVAILABLE links to it, PENDING shows the IST date, REVOKED the reason", async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, [CERT_PENDING, CERT_AVAILABLE, CERT_REVOKED]));
    render(<MyCertificates />);
    const cards = await screen.findAllByTestId("certificate-card");
    expect(cards.map((c) => c.getAttribute("data-status"))).toEqual(["PENDING", "AVAILABLE", "REVOKED"]);

    const [pending, available, revoked] = cards;
    expect(within(pending).getByRole("heading", { name: "DCA" })).toBeInTheDocument();
    expect(within(pending).queryByTestId("certificate-no")).toBeNull(); // the ID is shown only once released
    expect(within(pending).getByTestId("certificate-status")).toHaveTextContent("Pending");
    expect(within(pending).getByTestId("certificate-available-on")).toHaveTextContent("25 Dec 2026");
    expect(pending).toHaveTextContent(/released 7 days after the result/);
    expect(within(pending).queryByRole("link", { name: /view certificate/i })).toBeNull();

    expect(available).toHaveTextContent("18/20");
    expect(available).toHaveTextContent("90%");
    expect(within(available).getByTestId("certificate-status")).toHaveTextContent("Available");
    expect(within(available).getByRole("link", { name: /view certificate/i })).toHaveAttribute("href", "/dashboard/certificates/c1");

    expect(within(revoked).getByTestId("certificate-status")).toHaveTextContent("Revoked");
    expect(within(revoked).getByTestId("certificate-revoke-reason")).toHaveTextContent("Exam taken by another person");
    expect(revoked).toHaveTextContent(/contact the institute/i);
    expect(within(revoked).queryByRole("link", { name: /view certificate/i })).toBeNull();
  });
});
