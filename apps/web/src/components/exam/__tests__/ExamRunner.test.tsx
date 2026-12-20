import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { errorResponse, jsonResponse, clearCsrfCookie, setCsrfCookie } from "@/test/forms";
import { MockLink } from "@/test/next-mocks";
import { routeFetch } from "@/components/admission/__tests__/fixtures";
import { pendingKey, positionKey } from "@/lib/exam";
import { resetSessionForTests } from "@/lib/session";
import { ExamRunner } from "../ExamRunner";
import { RESULT, T0, attempt, finished, iso } from "./fixtures";

const navigation = vi.hoisted(() => ({ hardNavigate: vi.fn() }));
vi.mock("@/lib/navigation", () => navigation);
vi.mock("next/link", () => ({ default: MockLink }));

type Handler = (init: RequestInit | undefined, url: string) => Response | Promise<Response>;
const fetchMock = vi.fn<typeof fetch>();
const use = (routes: Record<string, Handler | Handler[]>) => fetchMock.mockImplementation(routeFetch(routes));
const ok = (body: unknown): Handler => () => jsonResponse(200, body);
const networkDown: Handler = () => {
  throw new TypeError("fetch failed");
};
const saved: Handler = () => jsonResponse(200, { savedAt: iso(Date.now()), serverNow: iso(Date.now()) });

const calls = (method: string, path: string) =>
  fetchMock.mock.calls.filter(([u, init]) => String(u) === `/api/v1${path}` && (init?.method ?? "GET") === method);
const bodyOf = (call: Parameters<typeof fetch>) => JSON.parse(String(call[1]?.body));

/** Advance fake time and let promises (fetch mocks, React updates) settle. */
async function tick(ms = 0) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  for (let i = 0; i < 5; i++) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
}

const radio = (name: RegExp) => screen.getByRole("radio", { name });
const timer = () => screen.getByTestId("exam-timer");

describe("ExamRunner", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(T0);
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    navigation.hardNavigate.mockReset();
    setCsrfCookie();
    resetSessionForTests();
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    clearCsrfCookie();
    document.documentElement.removeAttribute("data-exam-focus");
    document.body.style.overflow = "";
  });

  it("timer uses the server clock offset (client 2 min behind → 13:00 left), focus mode, Hindi text and a real radio group", async () => {
    use({ "GET /me/attempts/att1": ok(attempt({ serverAhead: 120_000, minutesLeft: 13 })) });
    render(<ExamRunner id="att1" />);
    await tick();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/me/attempts/att1");
    expect(timer()).toHaveTextContent("13:00");
    expect(timer()).toHaveAttribute("role", "timer");
    expect(document.documentElement).toHaveAttribute("data-exam-focus");
    expect(screen.getByTestId("question-heading")).toHaveTextContent("Question 1 of 3");
    expect(screen.getByText("CPU का पूरा नाम क्या है?")).toHaveAttribute("lang", "hi");
    const radios = screen.getAllByRole("radio");
    expect(radios).toHaveLength(4);
    radios.forEach((r) => expect(r).toHaveAttribute("name", "answer"));
    expect(screen.getByRole("radiogroup", { name: /what does cpu stand for/i })).toBeInTheDocument();

    await tick(60_000);
    expect(timer()).toHaveTextContent("12:00");
  });

  it("announces politely only at 5 and 1 minute left, then auto-submits once at 0 with the latest answers and shows the result", async () => {
    use({
      "GET /me/attempts/att1": ok(attempt({ minutesLeft: 6 })),
      "PUT /me/attempts/att1/answers": saved,
      "POST /me/attempts/att1/submit": ok(finished({ ...RESULT, status: "EXPIRED", submittedAt: iso(T0 + 6 * 60_000) })),
    });
    render(<ExamRunner id="att1" />);
    await tick();
    const live = screen.getByTestId("timer-announcement");
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toBeEmptyDOMElement();

    fireEvent.click(radio(/central processing unit/i));
    await tick(30_000);
    expect(live).toBeEmptyDOMElement();
    await tick(31_000); // 4:59 left
    expect(live).toHaveTextContent("5 minutes left");
    await tick(60_000);
    expect(live).toHaveTextContent("5 minutes left"); // not every second / minute
    await tick(3 * 60_000); // 0:59 left
    expect(live).toHaveTextContent("1 minute left");
    fireEvent.click(screen.getAllByRole("button", { name: /question 3/i })[0]);
    fireEvent.click(radio(/1024 bytes/i));

    await tick(60_000);
    const submits = calls("POST", "/me/attempts/att1/submit");
    expect(submits).toHaveLength(1);
    expect(bodyOf(submits[0]).answers).toEqual(
      expect.arrayContaining([
        { questionId: "q1", selectedIndex: 0 },
        { questionId: "q3", selectedIndex: 1 },
      ]),
    );
    expect(screen.getByTestId("exam-result")).toBeInTheDocument();
    expect(screen.getByText("Time ran out; your saved answers were marked.")).toBeInTheDocument();
    expect(document.documentElement).not.toHaveAttribute("data-exam-focus");
    expect(sessionStorage.getItem(pendingKey("att1"))).toBeNull();
    await tick(30_000);
    expect(calls("POST", "/me/attempts/att1/submit")).toHaveLength(1);
  });

  it("autosave is batched (EXAM_RULES.autosaveSeconds) and immediate on Next; status Saving… → Saved", async () => {
    use({ "GET /me/attempts/att1": ok(attempt()), "PUT /me/attempts/att1/answers": saved });
    render(<ExamRunner id="att1" />);
    await tick();
    expect(screen.getByTestId("save-status")).toHaveTextContent("Saved");

    fireEvent.click(radio(/central processing unit/i));
    fireEvent.click(radio(/computer personal unit/i));
    expect(screen.getByTestId("save-status")).toHaveTextContent("Saving…");
    expect(JSON.parse(sessionStorage.getItem(pendingKey("att1"))!)).toEqual({ q1: 1 });
    await tick(4_900);
    expect(calls("PUT", "/me/attempts/att1/answers")).toHaveLength(0);
    await tick(100);
    const puts = calls("PUT", "/me/attempts/att1/answers");
    expect(puts).toHaveLength(1);
    expect(bodyOf(puts[0])).toEqual({ answers: [{ questionId: "q1", selectedIndex: 1 }] });
    expect(screen.getByTestId("save-status")).toHaveTextContent("Saved");
    expect(sessionStorage.getItem(pendingKey("att1"))).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /^next/i }));
    await tick();
    expect(calls("PUT", "/me/attempts/att1/answers")).toHaveLength(1); // nothing unsaved
    expect(screen.getByTestId("question-heading")).toHaveTextContent("Question 2 of 3");
    expect(screen.getByTestId("question-heading")).toHaveFocus();
    expect(sessionStorage.getItem(positionKey("att1"))).toBe("1");

    fireEvent.click(radio(/ctrl\+s/i));
    fireEvent.click(screen.getByRole("button", { name: /^previous/i }));
    await tick();
    const after = calls("PUT", "/me/attempts/att1/answers");
    expect(after).toHaveLength(2);
    expect(bodyOf(after[1])).toEqual({ answers: [{ questionId: "q2", selectedIndex: 0 }] });
  });

  it("network error: shows 'Not saved — retrying', keeps answers in sessionStorage and retries until saved", async () => {
    use({
      "GET /me/attempts/att1": ok(attempt()),
      "PUT /me/attempts/att1/answers": [networkDown, networkDown, saved],
    });
    render(<ExamRunner id="att1" />);
    await tick();
    fireEvent.click(radio(/central processing unit/i));
    await tick(5_000);
    expect(screen.getByTestId("save-status")).toHaveTextContent("Not saved — retrying");
    expect(JSON.parse(sessionStorage.getItem(pendingKey("att1"))!)).toEqual({ q1: 0 });

    const onBeforeUnload = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(onBeforeUnload);
    expect(onBeforeUnload.defaultPrevented).toBe(true);

    await tick(2_000); // first retry fails
    expect(calls("PUT", "/me/attempts/att1/answers")).toHaveLength(2);
    await tick(4_000); // second retry succeeds
    expect(calls("PUT", "/me/attempts/att1/answers")).toHaveLength(3);
    expect(screen.getByTestId("save-status")).toHaveTextContent("Saved");
    expect(sessionStorage.getItem(pendingKey("att1"))).toBeNull();

    const later = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(later);
    expect(later.defaultPrevented).toBe(false);
  });

  it("refresh-safe: restores unsent answers and the question from sessionStorage and sends them at once", async () => {
    sessionStorage.setItem(pendingKey("att1"), JSON.stringify({ q2: 0 }));
    sessionStorage.setItem(positionKey("att1"), "1");
    use({ "GET /me/attempts/att1": ok(attempt({ selected: [2, null, null] })), "PUT /me/attempts/att1/answers": saved });
    render(<ExamRunner id="att1" />);
    await tick();
    expect(screen.getByTestId("question-heading")).toHaveTextContent("Question 2 of 3");
    expect(radio(/ctrl\+s/i)).toBeChecked();
    const puts = calls("PUT", "/me/attempts/att1/answers");
    expect(puts).toHaveLength(1);
    expect(bodyOf(puts[0])).toEqual({ answers: [{ questionId: "q2", selectedIndex: 0 }] });
    const palette = screen.getByRole("navigation", { name: "Question palette" });
    const items = within(palette).getAllByTestId("palette-item");
    expect(items.map((b) => b.getAttribute("data-state"))).toEqual(["answered", "answered", "unanswered"]);
    expect(items[1]).toHaveAttribute("aria-current", "step");
    expect(items[2]).toHaveAccessibleName("Question 3, not answered");
  });

  it("submit: confirm dialog shows answered / unanswered counts, posts the latest answers once, then shows the result", async () => {
    let resolveSubmit: (r: Response) => void = () => {};
    use({
      "GET /me/attempts/att1": ok(attempt()),
      "PUT /me/attempts/att1/answers": saved,
      "POST /me/attempts/att1/submit": () => new Promise<Response>((r) => (resolveSubmit = r)),
    });
    render(<ExamRunner id="att1" />);
    await tick();
    fireEvent.click(radio(/central processing unit/i));
    fireEvent.click(screen.getByTestId("open-submit"));
    const dialog = screen.getByRole("dialog", { name: "Submit your exam?" });
    expect(within(dialog).getByTestId("submit-answered")).toHaveTextContent("1");
    expect(within(dialog).getByTestId("submit-unanswered")).toHaveTextContent("2");
    expect(dialog).toHaveTextContent("2 questions are not answered");

    const confirm = within(dialog).getByTestId("confirm-submit");
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await tick();
    expect(confirm).toBeDisabled();
    const submits = calls("POST", "/me/attempts/att1/submit");
    expect(submits).toHaveLength(1);
    expect(bodyOf(submits[0]).answers).toEqual(
      expect.arrayContaining([
        { questionId: "q1", selectedIndex: 0 },
        { questionId: "q2", selectedIndex: null },
      ]),
    );
    resolveSubmit(jsonResponse(200, finished()));
    await tick();
    expect(screen.getByRole("heading", { level: 1, name: "DCA: Passed" })).toHaveFocus();
    expect(screen.getByTestId("result-score")).toHaveTextContent("2 / 3");
    expect(screen.getByTestId("result-percent")).toHaveTextContent("66.67%");
    expect(screen.getByTestId("result-grade")).toHaveTextContent("B");
    expect(screen.getByTestId("result-badge")).toHaveTextContent("Passed");
    expect(screen.getByText(/certificate will be available about 7 days after the result/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view all results/i })).toHaveAttribute("href", "/dashboard/results");
    await tick(10_000);
    expect(calls("PUT", "/me/attempts/att1/answers")).toHaveLength(0); // autosave stopped by submit
  });

  it("409 on submit (already finished on the server) loads the result instead", async () => {
    use({
      "GET /me/attempts/att1": [ok(attempt()), ok(finished({ ...RESULT, passed: false, percent: 33.33, score: 1, grade: "F" }))],
      "POST /me/attempts/att1/submit": () => errorResponse(409, "CONFLICT", "Attempt already finished"),
    });
    render(<ExamRunner id="att1" />);
    await tick();
    fireEvent.click(screen.getByTestId("open-submit"));
    fireEvent.click(screen.getByTestId("confirm-submit"));
    await tick();
    expect(calls("GET", "/me/attempts/att1")).toHaveLength(2);
    expect(screen.getByTestId("result-badge")).toHaveTextContent("Failed");
    expect(screen.getByText(/below the pass mark/i)).toBeInTheDocument();
  });

  it("409 on autosave (deadline passed elsewhere) finishes the exam and shows the result", async () => {
    use({
      "GET /me/attempts/att1": ok(attempt()),
      "PUT /me/attempts/att1/answers": () => errorResponse(409, "CONFLICT", "Deadline passed"),
      "POST /me/attempts/att1/submit": ok(finished()),
    });
    render(<ExamRunner id="att1" />);
    await tick();
    fireEvent.click(radio(/central processing unit/i));
    await tick(5_000);
    expect(calls("POST", "/me/attempts/att1/submit")).toHaveLength(1);
    expect(screen.getByTestId("exam-result")).toBeInTheDocument();
  });

  it("a finished attempt opened again shows the result and no questions or answers", async () => {
    use({ "GET /me/attempts/att1": ok(finished()) });
    render(<ExamRunner id="att1" />);
    await tick();
    expect(screen.getByTestId("exam-result")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByTestId("exam-timer")).toBeNull();
  });

  it("an attempt whose deadline has already passed is submitted right away", async () => {
    use({ "GET /me/attempts/att1": ok(attempt({ minutesLeft: 0 })), "POST /me/attempts/att1/submit": ok(finished()) });
    render(<ExamRunner id="att1" />);
    await tick();
    expect(calls("POST", "/me/attempts/att1/submit")).toHaveLength(1);
    expect(screen.getByTestId("exam-result")).toBeInTheDocument();
  });

  it("404 shows 'Exam not found'", async () => {
    use({});
    render(<ExamRunner id="att1" />);
    await tick();
    expect(screen.getByRole("heading", { name: "Exam not found" })).toBeInTheDocument();
  });
});
