import { QUESTION_CSV_COLUMNS, QUESTION_CSV_LIMITS } from "@vc/shared";

/** One CSV cell: quoted when it holds a comma, quote or line break (RFC 4180). */
export const csvCell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export const csvLine = (cells: readonly string[]) => cells.map(csvCell).join(",");

/** What each import column means (shown next to the upload). */
export const QUESTION_CSV_HELP: Record<(typeof QUESTION_CSV_COLUMNS)[number], string> = {
  text: "The question in English (required).",
  text_hi: "The question in Hindi (optional, leave empty if none).",
  option_a: "Option A (required).",
  option_b: "Option B (required).",
  option_c: "Option C (required).",
  option_d: "Option D (required). The 4 options must all be different.",
  correct: "The correct option: A, B, C or D.",
};

export const QUESTION_CSV_EXAMPLE = [
  "What does CPU stand for?",
  "सीपीयू का पूरा नाम क्या है?",
  "Central Processing Unit",
  "Computer Personal Unit",
  "Central Program Utility",
  "Control Processing Unit",
  "A",
] as const;

/** Header row + one example row. Starts with a UTF-8 BOM so Excel shows the Hindi text correctly. */
export function questionCsvTemplate(): string {
  return `﻿${csvLine(QUESTION_CSV_COLUMNS)}\r\n${csvLine(QUESTION_CSV_EXAMPLE)}\r\n`;
}

/** Browsers report .csv files as text/csv, application/vnd.ms-excel (Windows with Excel) or nothing. */
const CSV_TYPES = ["text/csv", "application/csv", "text/plain", "application/vnd.ms-excel", ""];

/** Client-side check before upload (the server checks again). Returns an error message or null. */
export function checkCsvFile(file: File): string | null {
  if (!/\.csv$/i.test(file.name) || !CSV_TYPES.includes(file.type)) return "Choose a .csv file (save the sheet as “CSV UTF-8” in Excel).";
  if (file.size === 0) return "This file is empty.";
  if (file.size > QUESTION_CSV_LIMITS.maxBytes) {
    return `This file is too large (${Math.ceil(file.size / 1024)} KB). The limit is ${QUESTION_CSV_LIMITS.maxBytes / (1024 * 1024)} MB.`;
  }
  return null;
}

/** "row 3" → 3 (for sorting the import errors); unknown keys go last. */
export const rowNumber = (key: string) => {
  const m = /(\d+)/.exec(key);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
};

export const LETTERS = ["A", "B", "C", "D"] as const;
