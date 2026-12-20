"use client";

import { QUESTION_CSV_COLUMNS, QUESTION_CSV_FIELD, QUESTION_CSV_LIMITS, type QuestionImportResultDto } from "@vc/shared";
import { useId, useRef, useState, type ChangeEvent } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { apiGet, apiPost, isApiRequestError } from "@/lib/api";
import { downloadText, TableRegion, TD, TH, THEAD, writeError } from "./common";
import { checkCsvFile, LETTERS, QUESTION_CSV_HELP, questionCsvTemplate, rowNumber } from "./csv";

type Phase = "idle" | "checking" | "preview" | "errors" | "importing" | "done";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * CSV import for one exam: choose a file → POST …/import?dryRun=1 (nothing saved) → preview or per-row errors →
 * "Import N questions" (POST without dryRun, one transaction) → result. Also "Download template" (built here)
 * and "Export CSV" (GET …/export.csv, same columns, round-trips with the import).
 */
export function CsvImport({ examId, fileSlug, onImported }: { examId: string; fileSlug: string; onImported: (r: QuestionImportResultDto) => void }) {
  const inputId = useId();
  const helpId = `${inputId}-help`;
  const fileErrId = `${inputId}-error`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [preview, setPreview] = useState<QuestionImportResultDto | null>(null);
  const [rowErrors, setRowErrors] = useState<[string, string][]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [result, setResult] = useState<QuestionImportResultDto | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const busy = phase === "checking" || phase === "importing";
  const running = useRef(false);

  const path = `/admin/exams/${encodeURIComponent(examId)}/questions/import`;

  async function send(f: File, dryRun: boolean) {
    if (running.current) return;
    running.current = true;
    setPhase(dryRun ? "checking" : "importing");
    setMessage(null);
    setRowErrors([]);
    const body = new FormData();
    body.append(QUESTION_CSV_FIELD, f, f.name);
    try {
      const r = await apiPost<QuestionImportResultDto>(path, body, dryRun ? { query: { dryRun: 1 } } : undefined);
      if (dryRun) {
        setPreview(r);
        setPhase("preview");
      } else {
        setResult(r);
        setPreview(null);
        setFile(null);
        if (inputRef.current) inputRef.current.value = "";
        setPhase("done");
        onImported(r);
      }
    } catch (err) {
      if (isApiRequestError(err) && err.status === 422 && err.fields && Object.keys(err.fields).length > 0) {
        setRowErrors(Object.entries(err.fields).sort(([a], [b]) => rowNumber(a) - rowNumber(b)));
        setMessage(err.message || "The file has errors. Nothing was saved.");
        setPreview(null);
        setPhase("errors");
      } else {
        const r = writeError(err);
        if (r) setMessage(r.message);
        setPhase(dryRun ? "idle" : "preview");
      }
    } finally {
      running.current = false;
    }
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    setResult(null);
    setPreview(null);
    setRowErrors([]);
    setMessage(null);
    if (!f) {
      setFile(null);
      setPhase("idle");
      return;
    }
    const problem = checkCsvFile(f);
    if (problem) {
      setFileError(problem);
      setFile(null);
      setPhase("idle");
      e.target.value = "";
      return;
    }
    setFileError(null);
    setFile(f);
    void send(f, true);
  }

  async function onExport() {
    if (exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const text = await apiGet<string>(`/admin/exams/${encodeURIComponent(examId)}/questions/export.csv`);
      const csv = typeof text === "string" ? text : "";
      downloadText(`questions-${fileSlug}.csv`, csv.startsWith("﻿") ? csv : `﻿${csv}`);
    } catch (err) {
      const r = writeError(err);
      if (r) setExportError(r.message);
    } finally {
      setExporting(false);
    }
  }

  return (
    <Card className="space-y-4" data-testid="csv-import">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Import or export questions (CSV)</h2>
          <p className="text-sm text-ink-soft">
            Add many questions at once from a spreadsheet saved as CSV. The file is checked first; nothing is saved until you confirm.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => downloadText("questions-template.csv", questionCsvTemplate())}
            leftIcon={<Icon name="fileText" size={16} />}
            data-testid="csv-template"
          >
            Download template
          </Button>
          <Button variant="outline" size="sm" onClick={onExport} loading={exporting} leftIcon={exporting ? undefined : <Icon name="clipboard" size={16} />} data-testid="csv-export">
            Export CSV
          </Button>
        </div>
      </div>
      {exportError ? <Alert tone="error">{exportError}</Alert> : null}

      <details className="rounded-md border border-border bg-muted p-3 text-sm" open>
        <summary className="min-h-11 cursor-pointer content-center font-semibold text-navy-900">Columns in the file</summary>
        <div id={helpId} className="mt-2 space-y-2">
          <p>
            The first row must be the header row, exactly: <code className="break-all">{QUESTION_CSV_COLUMNS.join(",")}</code>. Save as
            UTF-8 (Excel: “CSV UTF-8”) so Hindi text is kept. Up to {QUESTION_CSV_LIMITS.maxRows} questions and{" "}
            {QUESTION_CSV_LIMITS.maxBytes / (1024 * 1024)} MB per file. Questions whose text already exists in this exam are skipped.
          </p>
          <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[8rem_1fr]">
            {QUESTION_CSV_COLUMNS.map((c) => (
              <div key={c} className="contents">
                <dt className="font-mono font-semibold">{c}</dt>
                <dd className="mb-1 sm:mb-0">{QUESTION_CSV_HELP[c]}</dd>
              </div>
            ))}
          </dl>
        </div>
      </details>

      <div className="space-y-1.5">
        <label htmlFor={inputId} className="block text-sm font-semibold text-navy-900">
          CSV file
        </label>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          name={QUESTION_CSV_FIELD}
          accept=".csv,text/csv"
          onChange={onPick}
          disabled={busy}
          aria-invalid={fileError ? true : undefined}
          aria-describedby={[helpId, fileError ? fileErrId : null].filter(Boolean).join(" ")}
          data-testid="csv-file"
          className="block w-full max-w-full text-sm file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-md file:border-2 file:border-brand-600 file:bg-surface file:px-4 file:font-heading file:font-semibold file:text-brand-700 hover:file:bg-brand-50"
        />
        {fileError ? (
          <p id={fileErrId} role="alert" className="flex items-start gap-1.5 text-sm font-medium text-danger-700">
            <Icon name="xCircle" size={16} className="mt-0.5 shrink-0" />
            {fileError}
          </p>
        ) : null}
      </div>

      <div aria-live="polite" className="space-y-3">
        {phase === "checking" ? <p className="text-sm text-ink-soft">Checking the file…</p> : null}

        {phase === "errors" ? (
          <div data-testid="csv-errors" className="space-y-2">
            <Alert tone="error" title="The file has errors. Nothing was saved.">
              {message && message !== "The file has errors. Nothing was saved." ? <p>{message}</p> : null}
              <p>Fix these rows in the file and choose it again (row 1 is the header row).</p>
            </Alert>
            <ul className="max-h-64 space-y-1 overflow-y-auto rounded-md border border-border p-3 text-sm">
              {rowErrors.map(([k, msg]) => (
                <li key={k} data-testid="csv-error-row">
                  <span className="font-semibold capitalize">{k}:</span> {msg}
                </li>
              ))}
            </ul>
          </div>
        ) : message ? (
          <Alert tone="error">{message}</Alert>
        ) : null}

        {preview && (phase === "preview" || phase === "importing") ? (
          <div data-testid="csv-preview" className="space-y-3">
            <p className="font-semibold">Check passed: {file?.name}</p>
            <ul className="grid gap-2 text-sm sm:grid-cols-3">
              <li className="rounded-md bg-muted p-3">
                Rows in file: <strong data-testid="csv-preview-rows" className="tabular-nums">{preview.rows}</strong>
              </li>
              <li className="rounded-md bg-muted p-3">
                Will be added: <strong data-testid="csv-preview-added" className="tabular-nums">{preview.added}</strong>
              </li>
              <li className="rounded-md bg-muted p-3">
                Duplicates skipped: <strong data-testid="csv-preview-skipped" className="tabular-nums">{preview.skippedDuplicates}</strong>
              </li>
            </ul>
            {preview.preview.length > 0 ? (
              <TableRegion label="First rows of the file">
                <table className="w-full min-w-[36rem] text-left text-sm">
                  <caption className="px-3 pt-2 text-left font-semibold">First {preview.preview.length} questions as they will be saved</caption>
                  <thead className={THEAD}>
                    <tr>
                      <th scope="col" className={TH}>Question</th>
                      <th scope="col" className={TH}>Options</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {preview.preview.map((q, i) => (
                      <tr key={i}>
                        <td className={TD}>{q.text}</td>
                        <td className={TD}>
                          <OptionList options={q.options} correctIndex={q.correctIndex} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableRegion>
            ) : null}
            {preview.added === 0 ? (
              <Alert tone="warning" live={false}>
                Every question in this file is already in the exam, so there is nothing to import.
              </Alert>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => file && send(file, false)}
                loading={phase === "importing"}
                disabled={preview.added === 0 || !file}
                data-testid="csv-commit"
              >
                Import {plural(preview.added, "question")}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setPreview(null);
                  setFile(null);
                  setPhase("idle");
                  if (inputRef.current) inputRef.current.value = "";
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : null}

        {phase === "done" && result ? (
          <div data-testid="csv-result">
            <Alert tone="success" title={`Imported ${plural(result.added, "question")}.`}>
              {result.skippedDuplicates > 0 ? `${plural(result.skippedDuplicates, "duplicate")} skipped. ` : ""}
              {result.rows} rows were read from the file.
            </Alert>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

/** Options with the correct one marked by an icon and the word "correct" (not by colour alone). */
export function OptionList({ options, correctIndex }: { options: string[]; correctIndex: number }) {
  return (
    <ol className="space-y-0.5">
      {options.map((o, i) => (
        <li key={i} className={i === correctIndex ? "font-semibold text-success-700" : undefined} data-correct={i === correctIndex ? "true" : undefined}>
          {i === correctIndex ? <Icon name="checkCircle" size={14} className="mr-1 inline align-[-2px]" /> : null}
          <span className="font-semibold">{LETTERS[i]}.</span> {o}
          {i === correctIndex ? <span className="sr-only"> (correct answer)</span> : null}
          {i === correctIndex ? <span aria-hidden="true" className="ml-1 text-xs uppercase"> correct</span> : null}
        </li>
      ))}
    </ol>
  );
}
