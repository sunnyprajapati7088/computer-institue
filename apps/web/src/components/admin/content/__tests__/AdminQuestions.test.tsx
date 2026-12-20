import type { AdminExamDto, AdminQuestionDto, Paginated, QuestionImportResultDto } from "@vc/shared";
import { QUESTION_CSV_COLUMNS, QUESTION_CSV_LIMITS } from "@vc/shared";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { byName, clearCsrfCookie, setCsrfCookie } from "@/test/forms";
import { MockLink } from "@/test/next-mocks";
import { AdminQuestions } from "../AdminQuestions";
import { QuestionForm } from "../QuestionForm";
import { csvLine, questionCsvTemplate } from "../csv";
import { SLOW, callsTo, fail, jsonBody, ok, routeFetch, stubObjectUrls } from "./helpers";

vi.mock("@/lib/navigation", () => ({ hardNavigate: vi.fn() }));
vi.mock("next/link", () => ({ default: MockLink }));

const fetchMock = vi.fn<typeof fetch>();

const EXAM: AdminExamDto = {
  id: "e1",
  courseSlug: "tally-prime",
  courseName: "Tally Prime",
  courseActive: true,
  durationMin: 15,
  questionCount: 20,
  passPercent: 40,
  isActive: true,
  activeQuestions: 1,
  totalQuestions: 2,
  attempts: 3,
};
const q = (over: Partial<AdminQuestionDto>): AdminQuestionDto => ({
  id: "q1",
  examId: "e1",
  text: "What is GST?",
  options: ["Goods and Services Tax", "General Sales Tax", "Government Service Tax", "Gross Sales Tax"],
  correctIndex: 0,
  isActive: true,
  used: 0,
  createdAt: "2026-12-01T05:00:00.000Z",
  updatedAt: "2026-12-01T05:00:00.000Z",
  ...over,
});
const NEW_Q = q({});
const USED_Q = q({ id: "q2", text: "Shortcut to open Gateway?", options: ["Alt+G", "Ctrl+G", "F1", "F12"], correctIndex: 1, used: 7, isActive: false });
const page = (items: AdminQuestionDto[], total = items.length): Paginated<AdminQuestionDto> => ({ items, page: 1, limit: 20, total });

const DRY: QuestionImportResultDto = {
  dryRun: true,
  rows: 3,
  added: 2,
  skippedDuplicates: 1,
  preview: [
    { text: "What is RAM?", options: ["Memory", "Printer", "Mouse", "Monitor"], correctIndex: 0 },
    { text: "What is a CPU?", options: ["Processor", "Keyboard", "Cable", "Disk"], correctIndex: 0 },
  ],
};

const csvFile = (name = "questions.csv", content = `${csvLine(QUESTION_CSV_COLUMNS)}\nWhat is RAM?,,Memory,Printer,Mouse,Monitor,A\n`, type = "text/csv") =>
  new File([content], name, { type });

describe("Admin exam questions", SLOW, () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    setCsrfCookie();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCsrfCookie();
    document.body.style.overflow = "";
  });

  it("lists questions with the correct option marked; delete only when never used (confirm says permanent)", async () => {
    fetchMock.mockImplementation(
      routeFetch({
        "GET /admin/exams": ok([EXAM]),
        "GET /admin/exams/e1/questions": [ok(page([NEW_Q, USED_Q])), ok(page([USED_Q]))],
        "DELETE /admin/questions/q1": ok({ ok: true }),
      }),
    );
    const user = userEvent.setup();
    render(<AdminQuestions examId="e1" />);
    const rows = await screen.findAllByTestId("question-row");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Questions: Tally Prime");
    expect(rows[0]).toHaveAttribute("data-used", "0");
    expect(rows[1]).toHaveAttribute("data-used", "7");
    const correct = rows[1].querySelector('[data-correct="true"]');
    expect(correct).toHaveTextContent("Ctrl+G");
    expect(correct).toHaveTextContent("(correct answer)");
    expect(rows[1]).toHaveTextContent("Switched off");
    expect(within(rows[1]).queryByTestId("question-delete")).toBeNull();
    expect(within(rows[1]).getByTestId("question-no-delete")).toHaveTextContent(/can only be switched off/);

    await user.click(within(rows[0]).getByTestId("question-delete"));
    const dialog = screen.getByRole("dialog", { name: "Delete this question permanently?" });
    expect(dialog).toHaveTextContent(/permanent and cannot be undone/);
    await user.click(within(dialog).getByRole("button", { name: "Delete permanently" }));
    expect(await screen.findByText("The question has been deleted.")).toBeInTheDocument();
    expect(callsTo(fetchMock, "DELETE", "/admin/questions/q1")).toHaveLength(1);
    await waitFor(() => expect(screen.getAllByTestId("question-row")).toHaveLength(1));
  });

  it("search and the active filter go to the API", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/exams": ok([EXAM]), "GET /admin/exams/e1/questions": ok(page([NEW_Q])) }));
    const user = userEvent.setup();
    render(<AdminQuestions examId="e1" />);
    await screen.findAllByTestId("question-row");
    await user.selectOptions(byName<HTMLSelectElement>("active"), "false");
    await user.type(byName("q"), "gst");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => {
      const urls = callsTo(fetchMock, "GET", "/admin/exams/e1/questions").map(([u]) => String(u));
      expect(urls.at(-1)).toContain("q=gst");
      expect(urls.at(-1)).toContain("active=false");
    });
  });

  it("unknown exam → not found; 403 → admin-only panel", async () => {
    fetchMock.mockImplementation(routeFetch({ "GET /admin/exams": ok([EXAM]), "GET /admin/exams/zzz/questions": fail(404, "NOT_FOUND", "Not found") }));
    const { unmount } = render(<AdminQuestions examId="zzz" />);
    expect(await screen.findByTestId("admin-not-found")).toHaveTextContent("Exam not found");
    unmount();
    fetchMock.mockImplementation(routeFetch({ "GET /admin/exams": fail(403, "FORBIDDEN", "Forbidden"), "GET /admin/exams/e1/questions": fail(403, "FORBIDDEN", "Forbidden") }));
    render(<AdminQuestions examId="e1" />);
    expect(await screen.findByTestId("admin-only-panel")).toBeInTheDocument();
  });

  describe("question form", () => {
    async function fill(user: ReturnType<typeof userEvent.setup>, options: string[]) {
      await user.type(byName("text"), "Which key saves a voucher in Tally?");
      for (const [i, o] of options.entries()) if (o) await user.type(byName(`options.${i}`), o);
    }

    it("needs exactly 4 different options and one correct answer", async () => {
      fetchMock.mockImplementation(routeFetch({}));
      const user = userEvent.setup();
      render(<QuestionForm examId="e1" onClose={() => {}} onSaved={() => {}} />);
      const form = screen.getByTestId("question-form");
      await fill(user, ["Ctrl+A", "ctrl+a", "Alt+S", ""]);
      await user.click(within(form).getByRole("button", { name: "Add question" }));
      expect(byName("options.3")).toHaveAttribute("aria-invalid", "true");
      expect(within(form).getByText("Choose the correct option")).toBeInTheDocument();

      await user.type(byName("options.3"), "Enter");
      await user.click(within(form).getByRole("button", { name: "Add question" }));
      expect(within(form).getByTestId("options-error")).toHaveTextContent("Options must be different");
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("posts questionSchema with the chosen correct index", async () => {
      fetchMock.mockImplementation(routeFetch({ "POST /admin/exams/e1/questions": ok(NEW_Q, 201) }));
      const onSaved = vi.fn();
      const user = userEvent.setup();
      render(<QuestionForm examId="e1" onClose={() => {}} onSaved={onSaved} />);
      await fill(user, ["Ctrl+A", "Ctrl+S", "Alt+S", "Enter"]);
      await user.type(byName("textHi"), "टैली में वाउचर सेव करने की कुंजी?");
      const radios = within(screen.getByRole("group", { name: /Correct answer/ })).getAllByRole("radio");
      expect(radios).toHaveLength(4);
      await user.click(radios[0]);
      expect(screen.getByRole("radio", { name: /A: Ctrl\+A\s*\(correct\)/ })).toBeChecked();
      await user.click(screen.getByRole("button", { name: "Add question" }));
      await waitFor(() => expect(onSaved).toHaveBeenCalledWith(NEW_Q, true));
      expect(jsonBody(callsTo(fetchMock, "POST", "/admin/exams/e1/questions")[0][1])).toEqual({
        text: "Which key saves a voucher in Tally?",
        textHi: "टैली में वाउचर सेव करने की कुंजी?",
        options: ["Ctrl+A", "Ctrl+S", "Alt+S", "Enter"],
        correctIndex: 0,
        isActive: true,
      });
    });
  });

  describe("CSV import", () => {
    it("explains the columns; choosing a file runs the dry run, shows the preview, then commits", async () => {
      const committed: QuestionImportResultDto = { ...DRY, dryRun: false };
      fetchMock.mockImplementation(
        routeFetch({
          "GET /admin/exams": ok([EXAM]),
          "GET /admin/exams/e1/questions": ok(page([NEW_Q])),
          "POST /admin/exams/e1/questions/import": [ok(DRY), ok(committed, 201)],
        }),
      );
      const user = userEvent.setup();
      render(<AdminQuestions examId="e1" />);
      const box = await screen.findByTestId("csv-import");
      for (const c of QUESTION_CSV_COLUMNS) expect(box).toHaveTextContent(c);

      await user.upload(within(box).getByLabelText("CSV file"), csvFile());
      const preview = await within(box).findByTestId("csv-preview");
      const [[dryUrl, dryInit]] = callsTo(fetchMock, "POST", "/admin/exams/e1/questions/import");
      expect(String(dryUrl)).toContain("dryRun=1");
      expect((dryInit?.body as FormData).get("file")).toBeInstanceOf(File);
      expect(within(preview).getByTestId("csv-preview-rows")).toHaveTextContent("3");
      expect(within(preview).getByTestId("csv-preview-added")).toHaveTextContent("2");
      expect(within(preview).getByTestId("csv-preview-skipped")).toHaveTextContent("1");
      expect(preview).toHaveTextContent("What is RAM?");

      await user.click(within(box).getByTestId("csv-commit"));
      expect(await within(box).findByTestId("csv-result")).toHaveTextContent("Imported 2 questions.");
      const calls = callsTo(fetchMock, "POST", "/admin/exams/e1/questions/import");
      expect(calls).toHaveLength(2);
      expect(String(calls[1][0])).not.toContain("dryRun");
      expect(within(box).queryByTestId("csv-preview")).toBeNull();
    });

    it("a 422 lists the row errors in row order and offers no import", async () => {
      fetchMock.mockImplementation(
        routeFetch({
          "GET /admin/exams": ok([EXAM]),
          "GET /admin/exams/e1/questions": ok(page([])),
          "POST /admin/exams/e1/questions/import": fail(422, "VALIDATION_FAILED", "The file has errors", {
            "row 12": "correct must be A, B, C or D",
            "row 3": "option_c is required",
          }),
        }),
      );
      const user = userEvent.setup();
      render(<AdminQuestions examId="e1" />);
      const box = await screen.findByTestId("csv-import");
      await user.upload(within(box).getByLabelText("CSV file"), csvFile());
      const errors = await within(box).findByTestId("csv-errors");
      expect(errors).toHaveTextContent("Nothing was saved");
      const items = within(errors).getAllByTestId("csv-error-row");
      expect(items[0]).toHaveTextContent("row 3: option_c is required");
      expect(items[1]).toHaveTextContent("row 12: correct must be A, B, C or D");
      expect(within(box).queryByTestId("csv-commit")).toBeNull();
    });

    it("checks type and size before uploading", async () => {
      fetchMock.mockImplementation(routeFetch({ "GET /admin/exams": ok([EXAM]), "GET /admin/exams/e1/questions": ok(page([])) }));
      render(<AdminQuestions examId="e1" />);
      const box = await screen.findByTestId("csv-import");
      const input = within(box).getByLabelText("CSV file");
      fireEvent.change(input, { target: { files: [csvFile("photo.png", "x", "image/png")] } });
      expect(await within(box).findByRole("alert")).toHaveTextContent("Choose a .csv file");
      const big = csvFile();
      Object.defineProperty(big, "size", { value: QUESTION_CSV_LIMITS.maxBytes + 1 });
      fireEvent.change(input, { target: { files: [big] } });
      expect(await within(box).findByRole("alert")).toHaveTextContent("too large");
      expect(callsTo(fetchMock, "POST", "/admin/exams/e1/questions/import")).toHaveLength(0);
    });

    it("downloads the template (header + example row) and exports the CSV", async () => {
      const blobs = stubObjectUrls();
      const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
      fetchMock.mockImplementation(
        routeFetch({
          "GET /admin/exams": ok([EXAM]),
          "GET /admin/exams/e1/questions": ok(page([])),
          "GET /admin/exams/e1/questions/export.csv": () => new Response(`${csvLine(QUESTION_CSV_COLUMNS)}\r\nQ,,a,b,c,d,A\r\n`, { status: 200, headers: { "content-type": "text/csv" } }),
        }),
      );
      const user = userEvent.setup();
      render(<AdminQuestions examId="e1" />);
      await user.click(await screen.findByTestId("csv-template"));
      const template = await blobs[0].text();
      expect(template.replace(/^﻿/, "").split("\r\n")[0]).toBe(QUESTION_CSV_COLUMNS.join(","));
      expect(template.split("\r\n").filter(Boolean)).toHaveLength(2);
      expect(questionCsvTemplate()).toContain(",A\r\n");

      await user.click(screen.getByTestId("csv-export"));
      await waitFor(() => expect(blobs).toHaveLength(2));
      expect(await blobs[1].text()).toContain("Q,,a,b,c,d,A");
      expect(click).toHaveBeenCalledTimes(2);
      click.mockRestore();
    });
  });
});
