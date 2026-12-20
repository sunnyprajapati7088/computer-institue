import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byName, clearCsrfCookie, errorResponse, setCsrfCookie } from "@/test/forms";
import { MockImage, MockLink } from "@/test/next-mocks";
import { resetSessionForTests } from "@/lib/session";
import { AdmissionForm } from "../AdmissionForm";
import { ADMISSION, COURSES, PROFILE, ok, routeFetch } from "./fixtures";

const nav = vi.hoisted(() => ({ push: vi.fn(), hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => ({ hardNavigate: nav.hardNavigate }));
vi.mock("next/link", () => ({ default: MockLink }));
vi.mock("next/image", () => ({ default: MockImage }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push, replace: vi.fn() }) }));

const fetchMock = vi.fn<typeof fetch>();
const BASE = { "GET /me/profile": ok(PROFILE), "GET /courses": ok(COURSES), "GET /me/admissions": ok([]) };

async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(byName<HTMLSelectElement>("courseSlug"), "dca");
  await user.type(byName<HTMLTextAreaElement>("qualification"), "12th pass, UP Board 2024");
  await user.click(byName("declaration"));
}

describe("AdmissionForm", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    nav.push.mockReset();
    nav.hardNavigate.mockReset();
    setCsrfCookie();
    resetSessionForTests();
    window.history.replaceState(null, "", "/dashboard/admission/new");
    URL.createObjectURL = vi.fn(() => "blob:preview");
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
    localStorage.clear();
  });

  it("shows the student's details read-only, preselects ?course= and shows its duration and fee", async () => {
    window.history.replaceState(null, "", "/dashboard/admission/new?course=adca");
    fetchMock.mockImplementation(routeFetch(BASE));
    const user = userEvent.setup();
    render(<AdmissionForm />);

    const details = await screen.findByTestId("student-details");
    expect(details).toHaveTextContent("Sita Devi");
    expect(details).toHaveTextContent("VCS26-000123");
    expect(details).toHaveTextContent("XXXX XXXX 1234");
    expect(details).toHaveTextContent("15 Jan 2003");
    expect(details.querySelector("input, textarea, select")).toBeNull();
    expect(screen.getByRole("link", { name: /edit profile/i })).toHaveAttribute("href", "/dashboard/profile");

    expect(await screen.findByTestId("course-summary")).toHaveTextContent("ADCA");
    expect(byName<HTMLSelectElement>("courseSlug")).toHaveValue("adca");
    expect(screen.getByTestId("course-duration")).toHaveTextContent("12 Months");
    expect(screen.getByTestId("course-fee")).toHaveTextContent("₹8,000");

    await user.selectOptions(byName<HTMLSelectElement>("courseSlug"), "tally");
    expect(screen.getByTestId("course-duration")).toHaveTextContent("3 Months");
    expect(screen.getByTestId("course-fee")).toHaveTextContent("₹3,000");
  });

  it("validates course, qualification and the declaration before calling the API, then clears fixed fields", async () => {
    fetchMock.mockImplementation(routeFetch(BASE));
    const user = userEvent.setup();
    render(<AdmissionForm />);
    await screen.findByTestId("student-details");
    await screen.findByRole("option", { name: "DCA" });

    await user.click(screen.getByRole("button", { name: /submit admission form/i }));
    expect(byName("courseSlug")).toHaveAttribute("aria-invalid", "true");
    expect(byName("qualification")).toHaveAttribute("aria-invalid", "true");
    expect(byName("declaration")).toHaveAttribute("aria-invalid", "true");
    const courseError = document.getElementById(byName("courseSlug").getAttribute("aria-describedby")!.split(" ").pop()!);
    expect(courseError).toHaveTextContent("Select a course");
    expect(screen.getByText(/please tick the declaration/i)).toBeInTheDocument();
    expect(byName("courseSlug")).toHaveFocus();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);

    await user.selectOptions(byName<HTMLSelectElement>("courseSlug"), "dca");
    expect(byName("courseSlug")).not.toHaveAttribute("aria-invalid");
    await user.click(byName("declaration"));
    expect(byName("declaration")).not.toHaveAttribute("aria-invalid");
  });

  it("rejects a signature file that is too large or not an image on the client", async () => {
    fetchMock.mockImplementation(routeFetch(BASE));
    const user = userEvent.setup({ applyAccept: false });
    render(<AdmissionForm />);
    await screen.findByRole("option", { name: "DCA" });
    await user.upload(byName("signature"), new File(["%PDF"], "sign.pdf", { type: "application/pdf" }));
    expect(await screen.findByText(/only jpeg, png or webp files are allowed/i)).toBeInTheDocument();
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
    await user.upload(byName("signature"), big);
    expect(await screen.findByText(/file is too large/i)).toBeInTheDocument();
  });

  it("submits multipart with the contract field names and opens the print page of the new admission", async () => {
    let sent: FormData | null = null;
    fetchMock.mockImplementation(
      routeFetch({
        ...BASE,
        "POST /me/admissions": (init) => {
          sent = init?.body as FormData;
          return new Response(JSON.stringify({ ...ADMISSION, id: "new-1", courseSlug: "dca", courseName: "DCA" }), {
            status: 201,
            headers: { "content-type": "application/json" },
          });
        },
      }),
    );
    const user = userEvent.setup();
    render(<AdmissionForm />);
    await screen.findByRole("option", { name: "DCA" });
    await fillValid(user);
    const sig = new File([new Uint8Array(500)], "sign.png", { type: "image/png" });
    await user.upload(byName("signature"), sig);
    await user.click(screen.getByRole("button", { name: /submit admission form/i }));

    await vi.waitFor(() => expect(nav.push).toHaveBeenCalledWith("/dashboard/admission/new-1/print?created=1"));
    expect(sent).toBeInstanceOf(FormData);
    const body = sent as unknown as FormData;
    expect([...body.keys()].sort()).toEqual(["courseSlug", "qualification", "signature"]);
    expect(body.get("courseSlug")).toBe("dca");
    expect(body.get("qualification")).toBe("12th pass, UP Board 2024");
    expect((body.get("signature") as File).name).toBe("sign.png");
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(post[0]).toBe("/api/v1/me/admissions");
    expect(new Headers(post[1]!.headers).get("x-csrf-token")).toBe("test-token");
  });

  it("sends no signature field when none is chosen", async () => {
    let sent: FormData | null = null;
    fetchMock.mockImplementation(
      routeFetch({
        ...BASE,
        "POST /me/admissions": (init) => {
          sent = init?.body as FormData;
          return new Response(JSON.stringify(ADMISSION), { status: 201, headers: { "content-type": "application/json" } });
        },
      }),
    );
    const user = userEvent.setup();
    render(<AdmissionForm />);
    await screen.findByRole("option", { name: "DCA" });
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: /submit admission form/i }));
    await vi.waitFor(() => expect(nav.push).toHaveBeenCalled());
    expect((sent as unknown as FormData).has("signature")).toBe(false);
  });

  it("409: says the student already applied and links to that admission", async () => {
    const existing = { ...ADMISSION, id: "old-7", courseSlug: "dca", courseName: "DCA", admissionNo: "VCS/ADM/2026/0007" };
    fetchMock.mockImplementation(
      routeFetch({
        ...BASE,
        // The list was empty when the page opened; the form fetches it again after the 409.
        "GET /me/admissions": [ok([]), ok([existing])],
        "POST /me/admissions": () => errorResponse(409, "CONFLICT", "Already applied"),
      }),
    );
    const user = userEvent.setup();
    render(<AdmissionForm />);
    await screen.findByRole("option", { name: "DCA" });
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: /submit admission form/i }));

    expect(await screen.findByText(/you have already applied for this course/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View admission VCS/ADM/2026/0007" })).toHaveAttribute("href", "/dashboard/admission/old-7/print");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("marks courses with a pending or approved admission as already applied", async () => {
    fetchMock.mockImplementation(routeFetch({ ...BASE, "GET /me/admissions": ok([ADMISSION]) }));
    const user = userEvent.setup();
    render(<AdmissionForm />);
    expect(await screen.findByRole("option", { name: "ADCA (already applied)" })).toBeInTheDocument();
    await user.selectOptions(byName<HTMLSelectElement>("courseSlug"), "adca");
    expect(screen.getByText(/you already have a pending admission for this course/i)).toBeInTheDocument();
  });

  it("maps 404 (course closed), 413 / 415 (signature) and 422 field errors to the right fields", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        ...BASE,
        "POST /me/admissions": [
          () => errorResponse(404, "NOT_FOUND", "Course not found"),
          () => errorResponse(413, "PAYLOAD_TOO_LARGE", "Too large"),
          () => errorResponse(415, "UNSUPPORTED_MEDIA", "Unsupported"),
          () => errorResponse(422, "VALIDATION_FAILED", "Invalid", { qualification: "Qualification is too short" }),
        ],
      }),
    );
    const user = userEvent.setup();
    render(<AdmissionForm />);
    await screen.findByRole("option", { name: "DCA" });
    await fillValid(user);
    const submit = () => user.click(screen.getByRole("button", { name: /submit admission form/i }));

    await submit();
    expect(await screen.findByText(/not open for admission/i)).toBeInTheDocument();
    expect(byName("courseSlug")).toHaveAttribute("aria-invalid", "true");
    expect(byName("courseSlug")).toHaveFocus();

    await submit();
    expect(await screen.findByText(/signature image is too large/i)).toBeInTheDocument();
    expect(byName("signature")).toHaveAttribute("aria-invalid", "true");

    await submit();
    expect(await screen.findByText("Only JPEG, PNG or WEBP files are allowed.")).toBeInTheDocument();

    await submit();
    expect(await screen.findByText("Qualification is too short")).toBeInTheDocument();
    expect(byName("qualification")).toHaveFocus();
  });

  it("401 on submit sends the student to login and back to this page", async () => {
    window.history.replaceState(null, "", "/dashboard/admission/new?course=dca");
    fetchMock.mockImplementation(routeFetch({ ...BASE, "POST /me/admissions": () => errorResponse(401, "UNAUTHENTICATED", "Login") }));
    const user = userEvent.setup();
    render(<AdmissionForm />);
    await screen.findByTestId("course-summary");
    await user.type(byName<HTMLTextAreaElement>("qualification"), "Graduate");
    await user.click(byName("declaration"));
    await user.click(screen.getByRole("button", { name: /submit admission form/i }));
    await vi.waitFor(() =>
      expect(nav.hardNavigate).toHaveBeenCalledWith("/login?next=%2Fdashboard%2Fadmission%2Fnew%3Fcourse%3Ddca&session=expired"),
    );
  });
});
