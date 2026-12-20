import { EXAM_RULES, type AttemptDto, type AttemptStatus, type ResultDto } from "@vc/shared";
import { formatDate } from "./admission";

/*
 * Online exam helpers (Phase 4). The countdown never trusts the client clock alone: every API answer carries
 * `serverNow`, and the client keeps `offset = serverNow - Date.now()` so "server time now" = Date.now() + offset.
 */

/** Milliseconds to add to Date.now() to get the server's clock. */
export function clockOffset(serverNow: string, clientNow: number): number {
  const s = Date.parse(serverNow);
  return Number.isFinite(s) ? s - clientNow : 0;
}

/** Milliseconds left until the deadline (never negative). */
export function remainingMs(deadlineAt: string | number, offset: number, clientNow: number): number {
  const d = typeof deadlineAt === "number" ? deadlineAt : Date.parse(deadlineAt);
  if (!Number.isFinite(d)) return 0;
  return Math.max(0, d - (clientNow + offset));
}

/** 754_000 → "12:34" (whole seconds, rounded up so "00:00" only shows when time is really up). */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** Spoken / readable form: "12 minutes 34 seconds", "1 minute", "45 seconds". */
export function timeLeftText(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const parts: string[] = [];
  if (m > 0) parts.push(`${m} ${m === 1 ? "minute" : "minutes"}`);
  if (s > 0 || m === 0) parts.push(`${s} ${s === 1 ? "second" : "seconds"}`);
  return parts.join(" ");
}

/** Screen-reader announcements happen only when these many minutes are left (never every second). */
export const ANNOUNCE_AT_MINUTES = [5, 1] as const;

/** The threshold (in minutes) crossed for this remaining time, e.g. 4:59 → 5, 0:59 → 1, else null. */
export function warningLevel(ms: number): 5 | 1 | null {
  if (ms <= 60_000) return 1;
  if (ms <= 5 * 60_000) return 5;
  return null;
}

/** Answer map: questionId → selected option index (null = cleared). */
export type AnswerMap = Record<string, number | null>;

export const AUTOSAVE_MS = EXAM_RULES.autosaveSeconds * 1000;
/** Retry delays after a failed autosave (network error / server busy); the last one repeats. */
export const RETRY_DELAYS_MS = [2000, 4000, 8000, 15000] as const;
export const retryDelay = (failures: number) => RETRY_DELAYS_MS[Math.min(Math.max(failures, 1), RETRY_DELAYS_MS.length) - 1];

/* ---------- sessionStorage: unsent answers + current question (refresh-safe) ---------- */

export const pendingKey = (attemptId: string) => `vc_exam_pending:${attemptId}`;
export const positionKey = (attemptId: string) => `vc_exam_pos:${attemptId}`;

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** Answers changed in this tab but not yet confirmed by the server. */
export function readPending(attemptId: string): AnswerMap {
  const raw = storage()?.getItem(pendingKey(attemptId));
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const out: AnswerMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v === null || (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 3)) out[k] = v as number | null;
    }
    return out;
  } catch {
    return {};
  }
}

export function writePending(attemptId: string, pending: AnswerMap) {
  const s = storage();
  if (!s) return;
  try {
    if (Object.keys(pending).length === 0) s.removeItem(pendingKey(attemptId));
    else s.setItem(pendingKey(attemptId), JSON.stringify(pending));
  } catch {
    /* storage full or blocked: the answers are still in memory and autosaved */
  }
}

export function readPosition(attemptId: string): number {
  const n = Number(storage()?.getItem(positionKey(attemptId)));
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

export function writePosition(attemptId: string, index: number) {
  try {
    storage()?.setItem(positionKey(attemptId), String(index));
  } catch {
    /* ignore */
  }
}

export function clearExamStorage(attemptId: string) {
  const s = storage();
  try {
    s?.removeItem(pendingKey(attemptId));
    s?.removeItem(positionKey(attemptId));
  } catch {
    /* ignore */
  }
}

/** Server answers merged with unsent ones from this tab (the tab's are newer). Unknown question ids are dropped. */
export function restoreAnswers(attempt: Pick<AttemptDto, "id" | "questions">): { answers: AnswerMap; pending: AnswerMap } {
  const ids = new Set(attempt.questions.map((q) => q.id));
  const answers: AnswerMap = {};
  for (const q of attempt.questions) answers[q.id] = q.selectedIndex;
  const pending: AnswerMap = {};
  for (const [k, v] of Object.entries(readPending(attempt.id))) {
    if (!ids.has(k)) continue;
    answers[k] = v;
    if (v !== attempt.questions.find((q) => q.id === k)?.selectedIndex) pending[k] = v;
  }
  return { answers, pending };
}

export const countAnswered = (answers: AnswerMap) => Object.values(answers).filter((v) => v !== null && v !== undefined).length;

/* ---------- results ---------- */

export const OPTION_LETTERS = ["A", "B", "C", "D"] as const;

/** "60%" / "62.5%" (the API sends at most two decimals). */
export const formatPercent = (p: number) => `${Number.isInteger(p) ? p : Number(p.toFixed(2))}%`;

export const ATTEMPT_STATUS_LABEL: Record<AttemptStatus, string> = {
  IN_PROGRESS: "In progress",
  SUBMITTED: "Submitted",
  EXPIRED: "Time ran out",
};

/** Date the certificate is expected (result + EXAM_RULES.certificateDelayDays). */
export function certificateDate(result: Pick<ResultDto, "submittedAt">): string {
  const t = Date.parse(result.submittedAt);
  if (!Number.isFinite(t)) return "";
  return formatDate(new Date(t + EXAM_RULES.certificateDelayDays * 86_400_000).toISOString());
}

/** ISO → "18 Dec 2026, 10:45 am" (India time). */
export function formatDateTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}
