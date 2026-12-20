import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCsrfCookie, errorResponse, jsonResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { SIGNED_IN_HINT_KEY, resetSessionForTests } from "@/lib/session";
import { Header } from "../Header";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const fetchMock = vi.fn<typeof fetch>();
const ME = { id: "u1", email: "ravi@example.com", role: "STUDENT", regNo: "VCS26-000001", fullName: "Ravi Kumar", photoUrl: "https://res.cloudinary.com/demo/r.jpg" };

describe("Header account area", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    navigation.hardNavigate.mockReset();
    resetSessionForTests();
    setCsrfCookie();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
    localStorage.clear();
  });

  it("never calls the API for visitors who have not signed in on this browser", () => {
    render(<Header />);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getAllByRole("link", { name: "Register" })[0]).toHaveAttribute("href", "/register");
  });

  it("shows the student's name, photo, Dashboard and Log out when signed in", async () => {
    localStorage.setItem(SIGNED_IN_HINT_KEY, "1");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, ME));
    render(<Header />);
    const accounts = await screen.findAllByTestId("header-account");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/auth/me");
    expect(accounts[0]).toHaveTextContent("Ravi");
    expect(accounts[0].querySelector('a[href="/dashboard"]')).toBeInTheDocument();
    expect(screen.getAllByAltText("Photo of Ravi Kumar")[0]).toHaveAttribute("src", ME.photoUrl);
    expect(screen.queryByRole("link", { name: "Register" })).toBeNull();
    // The desktop slot keeps the same fixed width as Register / Login.
    expect(accounts[0]).toHaveClass("w-60");
  });

  it("shows an Admin link instead of Dashboard for staff", async () => {
    localStorage.setItem(SIGNED_IN_HINT_KEY, "1");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { id: "a1", email: "owner@example.com", role: "ADMIN", fullName: "Vishal Owner" }));
    render(<Header />);
    const accounts = await screen.findAllByTestId("header-account");
    expect(accounts[0].querySelector('a[href="/admin"]')).toHaveTextContent("Admin");
    expect(accounts[0].querySelector('a[href="/dashboard"]')).toBeNull();
  });

  it("logs out: POST /auth/logout, clears the hint and goes home", async () => {
    localStorage.setItem(SIGNED_IN_HINT_KEY, "1");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, ME)).mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    const user = userEvent.setup();
    render(<Header />);
    await screen.findAllByTestId("header-account");
    await user.click(screen.getAllByRole("button", { name: /log out/i })[0]);
    await vi.waitFor(() => expect(navigation.hardNavigate).toHaveBeenCalledWith("/"));
    expect(fetchMock.mock.calls[1][0]).toBe("/api/v1/auth/logout");
    expect(localStorage.getItem(SIGNED_IN_HINT_KEY)).toBeNull();
  });

  it("falls back to Register / Login when the session has expired (401)", async () => {
    localStorage.setItem(SIGNED_IN_HINT_KEY, "1");
    fetchMock.mockResolvedValueOnce(errorResponse(401, "UNAUTHENTICATED", "Login required"));
    render(<Header />);
    expect(await screen.findAllByRole("link", { name: "Register" })).not.toHaveLength(0);
    expect(localStorage.getItem(SIGNED_IN_HINT_KEY)).toBeNull();
  });
});
