import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byName, clearCsrfCookie, errorResponse, jsonResponse, setCsrfCookie } from "@/test/forms";
import { MockLink } from "@/test/next-mocks";
import { SIGNED_IN_HINT_KEY, resetSessionForTests, sessionStore } from "@/lib/session";
import { LoginForm } from "../LoginForm";

const nav = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: nav.replace, push: vi.fn() }), usePathname: () => "/login" }));

const fetchMock = vi.fn<typeof fetch>();
const ME = { id: "u1", email: "ravi@example.com", role: "STUDENT", regNo: "VCS26-000001", fullName: "Ravi Kumar" };

async function logIn(user: ReturnType<typeof userEvent.setup>, userId = "VCS26-000001", password = "secret123") {
  await user.type(byName("userId"), userId);
  await user.type(byName("password"), password);
  await user.click(screen.getByRole("button", { name: /^log in$/i }));
}

describe("LoginForm", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    nav.replace.mockReset();
    setCsrfCookie();
    resetSessionForTests();
    window.history.replaceState(null, "", "/login");
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
    localStorage.clear();
  });

  it("validates before calling the API", async () => {
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.click(screen.getByRole("button", { name: /^log in$/i }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(byName("userId")).toHaveAttribute("aria-invalid", "true");
    expect(byName("userId")).toHaveFocus();
  });

  it("logs in with Reg ID + remember me, stores the session hint and goes to /dashboard", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, ME));
    const user = userEvent.setup();
    render(<LoginForm />);
    await user.click(byName("remember"));
    await logIn(user);
    await vi.waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/dashboard"));
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/auth/login");
    expect(JSON.parse(init!.body as string)).toEqual({ userId: "VCS26-000001", password: "secret123", remember: true });
    expect(sessionStore.get()).toMatchObject({ status: "authenticated", me: { regNo: "VCS26-000001" } });
    expect(localStorage.getItem(SIGNED_IN_HINT_KEY)).toBe("1");
  });

  it("follows a safe ?next= and ignores an open redirect", async () => {
    fetchMock.mockImplementation(async () => jsonResponse(200, ME));
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/login?next=%2Fdashboard%2Fprofile");
    const { unmount } = render(<LoginForm />);
    expect(screen.getByText(/please log in to continue/i)).toBeInTheDocument();
    await logIn(user);
    await vi.waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/dashboard/profile"));
    unmount();

    for (const evil of ["https%3A%2F%2Fevil.example%2Fx", "%2F%2Fevil.example", "%2F%5Cevil.example"]) {
      nav.replace.mockReset();
      window.history.replaceState(null, "", `/login?next=${evil}`);
      const r = render(<LoginForm />);
      await logIn(user);
      await vi.waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/dashboard"));
      r.unmount();
    }
  });

  it("sends ADMIN and STAFF to /admin when there is no safe ?next=, but follows a safe ?next=", async () => {
    for (const role of ["ADMIN", "STAFF"]) {
      fetchMock.mockReset();
      nav.replace.mockReset();
      resetSessionForTests();
      window.history.replaceState(null, "", "/login");
      fetchMock.mockResolvedValueOnce(jsonResponse(200, { id: "a1", email: "owner@example.com", role }));
      const user = userEvent.setup();
      const { unmount } = render(<LoginForm />);
      await logIn(user, "owner@example.com");
      await vi.waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/admin"));
      unmount();
    }
    nav.replace.mockReset();
    window.history.replaceState(null, "", "/login?next=%2Fadmin%2Fadmissions%3Fstatus%3DALL");
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { id: "a1", email: "owner@example.com", role: "ADMIN" }));
    const user = userEvent.setup();
    render(<LoginForm />);
    await logIn(user, "owner@example.com");
    await vi.waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/admin/admissions?status=ALL"));
  });

  it("shows wrong credentials (401) and clears the password", async () => {
    fetchMock.mockResolvedValueOnce(errorResponse(401, "UNAUTHENTICATED", "Invalid credentials"));
    const user = userEvent.setup();
    render(<LoginForm />);
    await logIn(user, "ravi@example.com", "wrongpass1");
    expect(await screen.findByRole("alert")).toHaveTextContent(/user id or password is incorrect/i);
    expect(byName("password")).toHaveValue("");
    expect(byName("password")).toHaveFocus();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("shows the locked message on 429 with the Retry-After time", async () => {
    fetchMock.mockResolvedValueOnce(errorResponse(429, "RATE_LIMITED", "Locked", undefined, { "retry-after": "600" }));
    const user = userEvent.setup();
    render(<LoginForm />);
    await logIn(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(/locked for about 10 minutes/i);
    expect(screen.getByRole("link", { name: /^reset password$/i })).toHaveAttribute("href", "/forgot-password");
  });

  it("shows notices for ?reset=1 and ?session=expired", () => {
    window.history.replaceState(null, "", "/login?reset=1");
    const { unmount } = render(<LoginForm />);
    expect(screen.getByRole("status")).toHaveTextContent(/password has been changed/i);
    unmount();
    window.history.replaceState(null, "", "/login?session=expired");
    render(<LoginForm />);
    expect(screen.getByRole("status")).toHaveTextContent(/session has ended/i);
  });
});
