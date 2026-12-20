import type { DashboardDto, ProfileDto } from "@vc/shared";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byName, clearCsrfCookie, errorResponse, jsonResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { resetSessionForTests, setSession, sessionStore } from "@/lib/session";
import { ChangePasswordForm } from "../ChangePasswordForm";
import { DashboardOverview } from "../DashboardOverview";
import { ProfilePanel } from "../ProfilePanel";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));

const fetchMock = vi.fn<typeof fetch>();

const DASH: DashboardDto = {
  counts: { totalCourses: 2, activeCourses: 1, completedCourses: 1, certificates: 1 },
  profile: {
    regNo: "VCS26-000123",
    fullName: "Sita Devi",
    email: "sita@example.com",
    mobile: "9876543210",
    photoUrl: "https://res.cloudinary.com/demo/sita.jpg",
    aadhaarMasked: "XXXX XXXX 1234",
  },
  unreadNotifications: 0,
};

const PROFILE: ProfileDto = {
  regNo: "VCS26-000123",
  email: "sita@example.com",
  fullName: "Sita Devi",
  fatherName: "Ram Lal",
  dob: "2003-01-15",
  gender: "FEMALE",
  mobile: "9876543210",
  address: "Main Market, Seohara",
  district: "Bijnor",
  state: "Uttar Pradesh",
  pincode: "246746",
  aadhaarMasked: "XXXX XXXX 1234",
  createdAt: "2026-12-01T10:00:00.000Z",
};

describe("Student portal", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    navigation.hardNavigate.mockReset();
    setCsrfCookie();
    resetSessionForTests();
    window.history.replaceState(null, "", "/dashboard");
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
    localStorage.clear();
  });

  it("dashboard renders DashboardDto: welcome, photo, Reg ID, counters and masked Aadhaar only", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, DASH));
    render(<DashboardOverview />);
    expect(await screen.findByRole("heading", { name: "Welcome, Sita Devi" })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/me/dashboard");
    expect(screen.getByTestId("reg-no")).toHaveTextContent("VCS26-000123");
    expect(screen.getAllByAltText("Photo of Sita Devi")[0]).toHaveAttribute("src", DASH.profile.photoUrl);
    expect(screen.getByTestId("count-totalCourses")).toHaveTextContent("2");
    expect(screen.getByTestId("count-activeCourses")).toHaveTextContent("1");
    expect(screen.getByTestId("count-certificates")).toHaveTextContent("1");
    expect(screen.getByTestId("aadhaar-masked")).toHaveTextContent("XXXX XXXX 1234");
    expect(document.body.textContent).not.toMatch(/\d{12}/);
    expect(screen.getByRole("link", { name: /edit profile/i })).toHaveAttribute("href", "/dashboard/profile");
  });

  it("a 401 from the API (expired or forged session) sends the student to /login with next", async () => {
    window.history.replaceState(null, "", "/dashboard/profile");
    setSession({ id: "u1", email: "sita@example.com", role: "STUDENT" });
    fetchMock.mockResolvedValueOnce(errorResponse(401, "UNAUTHENTICATED", "Login required"));
    render(<DashboardOverview />);
    await vi.waitFor(() =>
      expect(navigation.hardNavigate).toHaveBeenCalledWith("/login?next=%2Fdashboard%2Fprofile&session=expired"),
    );
    expect(sessionStore.get().status).toBe("anonymous");
  });

  it("profile: view, edit with server field errors, then save", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, PROFILE))
      .mockResolvedValueOnce(errorResponse(422, "VALIDATION_FAILED", "Invalid", { mobile: "This mobile number is already in use" }))
      .mockResolvedValueOnce(jsonResponse(200, { ...PROFILE, fullName: "Sita Devi Sharma", mobile: "9123456789" }));
    setSession({ id: "u1", email: "sita@example.com", role: "STUDENT", fullName: "Sita Devi" });
    const user = userEvent.setup();
    render(<ProfilePanel />);

    expect(await screen.findByText("Ram Lal")).toBeInTheDocument();
    expect(screen.getByText("XXXX XXXX 1234")).toBeInTheDocument();
    expect(screen.getByText("15 January 2003")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /edit profile/i }));
    expect(byName("fullName")).toHaveValue("Sita Devi");
    expect(document.querySelector('[name="email"]')).toBeNull();
    expect(document.querySelector('[name="aadhaar"]')).toBeNull();

    await user.clear(byName("fullName"));
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect(byName("fullName")).toHaveAttribute("aria-invalid", "true");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await user.type(byName("fullName"), "Sita Devi Sharma");
    await user.clear(byName("mobile"));
    await user.type(byName("mobile"), "9123456789");
    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect(await screen.findByText("This mobile number is already in use")).toBeInTheDocument();
    expect(byName("mobile")).toHaveAttribute("aria-invalid", "true");
    expect(byName("mobile")).toHaveFocus();
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe("/api/v1/me/profile");
    expect(init?.method).toBe("PATCH");
    expect(JSON.parse(init!.body as string)).toMatchObject({ fullName: "Sita Devi Sharma", mobile: "9123456789", gender: "FEMALE", district: "Bijnor" });

    await user.click(screen.getByRole("button", { name: /save changes/i }));
    expect(await screen.findByText(/profile has been updated/i)).toBeInTheDocument();
    expect(screen.getByText("Sita Devi Sharma")).toBeInTheDocument();
    expect(sessionStore.get().me?.fullName).toBe("Sita Devi Sharma");
  });

  it("profile: uploads a new photo (multipart) and shows a 415 error from the server", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(200, PROFILE))
      .mockResolvedValueOnce(errorResponse(415, "UNSUPPORTED_MEDIA", "Unsupported"))
      .mockResolvedValueOnce(jsonResponse(200, { photoUrl: "https://res.cloudinary.com/demo/new.jpg" }));
    const user = userEvent.setup();
    render(<ProfilePanel />);
    await screen.findByText("Ram Lal");
    const img = new File([new Uint8Array(1000)], "new.png", { type: "image/png" });
    await user.upload(byName("photo"), img);
    await user.click(screen.getByRole("button", { name: /upload photo/i }));
    expect(await screen.findByText(/please upload a jpg, png or webp photo/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /upload photo/i }));
    expect(await screen.findByText(/photo has been updated/i)).toBeInTheDocument();
    const body = fetchMock.mock.calls[2][1]!.body as FormData;
    expect(fetchMock.mock.calls[2][0]).toBe("/api/v1/me/photo");
    expect((body.get("photo") as File).name).toBe("new.png");
    expect(screen.getAllByAltText("Photo of Sita Devi")[0]).toHaveAttribute("src", "https://res.cloudinary.com/demo/new.jpg");
  });

  it("change password: validates, maps a wrong current password from the server, then succeeds", async () => {
    fetchMock
      .mockResolvedValueOnce(errorResponse(422, "VALIDATION_FAILED", "Invalid", { current: "Current password is wrong" }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    const user = userEvent.setup();
    render(<ChangePasswordForm />);
    await user.click(screen.getByRole("button", { name: /save new password/i }));
    expect(byName("current")).toHaveAttribute("aria-invalid", "true");
    await user.type(byName("current"), "oldpass12");
    await user.type(byName("next"), "newpass123");
    await user.type(byName("confirm"), "newpass123");
    await user.click(screen.getByRole("button", { name: /save new password/i }));
    expect(await screen.findByText("Current password is wrong")).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({ current: "oldpass12", next: "newpass123", confirm: "newpass123" });
    await user.click(screen.getByRole("button", { name: /save new password/i }));
    expect(await screen.findByText(/password has been updated/i)).toBeInTheDocument();
    expect(byName("current")).toHaveValue("");
    expect(within(document.body).queryByText("Current password is wrong")).toBeNull();
  });
});
