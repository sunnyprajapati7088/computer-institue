"use client";

import type { AttemptDto, ResultDto } from "@vc/shared";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { isUnauthenticated, redirectToLogin } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { Spinner } from "@/components/ui/Spinner";
import { apiGet, apiPost, isApiRequestError } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  OPTION_LETTERS,
  clearExamStorage,
  clockOffset,
  countAnswered,
  formatClock,
  retryDelay,
  timeLeftText,
  writePosition,
  type AnswerMap,
} from "@/lib/exam";
import { toAnswerList, useAutosave, type SaveStatus } from "./useAutosave";
import { useExamClock } from "./useExamClock";

export interface ExamSessionInit {
  answers: AnswerMap;
  pending: AnswerMap;
  index: number;
  offset: number;
  remaining: number;
}

const SUBMIT_TIMEOUT_MS = 30_000;

/** Hides the site header, footer and portal menu while the exam runs (see globals.css `[data-exam-focus]`). */
function useFocusMode() {
  useEffect(() => {
    const html = document.documentElement;
    html.setAttribute("data-exam-focus", "");
    return () => html.removeAttribute("data-exam-focus");
  }, []);
}

function SaveIndicator({ status }: { status: SaveStatus }) {
  const text = status === "saved" ? "Saved" : status === "saving" ? "Saving…" : "Not saved — retrying";
  return (
    <span
      data-testid="save-status"
      data-status={status}
      className={cn(
        "inline-flex items-center gap-1.5 text-sm font-semibold",
        status === "saved" && "text-success-700",
        status === "saving" && "text-ink-soft",
        status === "error" && "text-danger-700",
      )}
    >
      {status === "saving" ? (
        <Spinner size={14} label={null} />
      ) : (
        <Icon name={status === "saved" ? "checkCircle" : "alertTriangle"} size={16} />
      )}
      {text}
    </span>
  );
}

/**
 * The running exam (status IN_PROGRESS): timer from the server deadline, one question per screen with
 * Previous / Next and a question palette, autosave, submit with confirmation, auto-submit when time runs out.
 */
export function ExamSession({
  attempt,
  init,
  onFinished,
}: {
  attempt: AttemptDto;
  init: ExamSessionInit;
  onFinished: (result: ResultDto) => void;
}) {
  useFocusMode();
  const id = attempt.id;
  const questions = attempt.questions;
  const total = questions.length;
  const [index, setIndex] = useState(Math.min(init.index, Math.max(total - 1, 0)));
  const [offset, setOffset] = useState(init.offset);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [phase, setPhase] = useState<"running" | "submitting" | "timeup">("running");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [timeupError, setTimeupError] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const expiredRef = useRef(false);
  const navigatedRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const finishedRef = useRef(false);
  /** False after unmount: stops retry loops. */
  const aliveRef = useRef(true);
  const submitRef = useRef<(reason: "manual" | "timeout") => void>(() => {});

  const onServerNow = useCallback((serverNow: string, clientNow: number) => setOffset(clockOffset(serverNow, clientNow)), []);
  const onClosed = useCallback(() => submitRef.current("timeout"), []);
  const autosave = useAutosave({
    attemptId: id,
    initialAnswers: init.answers,
    initialPending: init.pending,
    onServerNow,
    onClosed,
  });

  const onExpire = useCallback(() => {
    expiredRef.current = true;
    submitRef.current("timeout");
  }, []);
  const { remaining, announcement } = useExamClock({
    deadlineAt: attempt.deadlineAt,
    offset,
    initialRemaining: init.remaining,
    onExpire,
  });

  const finish = useCallback(
    (result: ResultDto) => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      clearExamStorage(id);
      onFinished(result);
    },
    [id, onFinished],
  );

  /** The server already finished the attempt (409): read the result. Retries on network errors. */
  const loadResult = useCallback((): Promise<void> => {
    async function run(failures: number): Promise<void> {
      if (!aliveRef.current) return;
      try {
        const a = await apiGet<AttemptDto>(`/me/attempts/${encodeURIComponent(id)}`);
        if (a.result) return finish(a.result);
        throw new Error("Result not ready");
      } catch (err) {
        if (isUnauthenticated(err)) return redirectToLogin();
        setTimeupError("We could not load your result yet. Retrying…");
        setTimeout(() => void run(failures + 1), retryDelay(failures + 1));
      }
    }
    return run(0);
  }, [id, finish]);

  const doSubmit = useCallback(
    (first: "manual" | "timeout"): Promise<void> => {
      async function run(reason: "manual" | "timeout", failures: number): Promise<void> {
        if (!aliveRef.current) return;
        try {
          const res = await apiPost<AttemptDto>(
            `/me/attempts/${encodeURIComponent(id)}/submit`,
            { answers: toAnswerList(autosave.latest()) },
            { timeoutMs: SUBMIT_TIMEOUT_MS },
          );
          if (res?.result) return finish(res.result);
          return loadResult();
        } catch (err) {
          if (isUnauthenticated(err)) return redirectToLogin();
          if (isApiRequestError(err) && err.status === 409) return loadResult();
          if (reason === "timeout" || expiredRef.current) {
            // Time is up: keep trying (the server marks the saved answers anyway).
            setPhase("timeup");
            setConfirmOpen(false);
            setTimeupError("Could not reach the server. Retrying…");
            setTimeout(() => void run("timeout", failures + 1), retryDelay(failures + 1));
            return;
          }
          submittingRef.current = false;
          autosave.resume();
          setPhase("running");
          setSubmitError(isApiRequestError(err) ? err.message : "Could not submit. Please try again.");
        }
      }
      return run(first, 0);
    },
    [id, autosave, finish, loadResult],
  );

  const submit = useCallback(
    (reason: "manual" | "timeout") => {
      if (submittingRef.current) {
        if (reason === "timeout") setPhase("timeup");
        return;
      }
      submittingRef.current = true;
      autosave.stop();
      setSubmitError(null);
      if (reason === "timeout") {
        setConfirmOpen(false);
        setPhase("timeup");
      } else {
        setPhase("submitting");
      }
      void doSubmit(reason);
    },
    [autosave, doSubmit],
  );

  useEffect(() => {
    submitRef.current = submit;
  });

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  // Move focus to the question heading after Previous / Next / palette (not on first load).
  useEffect(() => {
    if (navigatedRef.current) headingRef.current?.focus();
  }, [index]);

  // Warn before closing / reloading the tab while answers are not saved yet.
  const guard = autosave.unsaved && phase === "running";
  useEffect(() => {
    if (!guard) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [guard]);

  function goTo(i: number) {
    if (i < 0 || i >= total || i === index) return;
    navigatedRef.current = true;
    autosave.flush();
    writePosition(id, i);
    setIndex(i);
  }

  const q = questions[index];
  const selected = q ? (autosave.answers[q.id] ?? null) : null;
  const answered = countAnswered(autosave.answers);
  const unanswered = total - answered;
  const busy = phase !== "running";
  const low = remaining <= 5 * 60_000;
  const critical = remaining <= 60_000;
  const timerLabelId = useId();
  const paletteHelpId = useId();

  if (phase === "timeup") {
    return (
      <div className="mx-auto max-w-xl py-10" data-testid="exam-timeup">
        <div role="status" className="rounded-lg border border-border bg-surface p-6 text-center shadow-card">
          <Icon name="clock" size={40} className="mx-auto text-danger-700" />
          <h1 className="mt-3 text-2xl font-bold">Time is up</h1>
          <p className="mt-2 text-ink-soft">Your answers are being submitted. Please wait for your result.</p>
          <div className="mt-4 flex justify-center">
            <Spinner size={28} label={null} />
          </div>
          {timeupError ? <p className="mt-3 text-sm text-danger-700">{timeupError}</p> : null}
        </div>
      </div>
    );
  }

  return (
    <div className="relative space-y-4" data-testid="exam-runner">
      {/* Polite announcements at 5 and 1 minute left only (never every second). */}
      <p className="sr-only" aria-live="polite" aria-atomic="true" data-testid="timer-announcement">
        {announcement}
      </p>
      <p className="sr-only" aria-live="polite">
        {autosave.status === "error" ? "Your answers are not saved yet. Retrying." : ""}
      </p>

      <div className="sticky top-0 z-30 rounded-lg border border-border bg-surface/95 px-4 py-3 shadow-card backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className="truncate font-heading text-sm font-semibold text-navy-900">{attempt.courseName}: Online Examination</p>
            <SaveIndicator status={autosave.status} />
          </div>
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-1.5 font-heading",
                critical ? "bg-danger-50 text-danger-700" : low ? "bg-warning-50 text-warning-700" : "bg-brand-50 text-navy-900",
              )}
            >
              <Icon name="clock" size={18} />
              <span id={timerLabelId} className="text-sm font-semibold">
                Time left
              </span>
              <span
                role="timer"
                aria-live="off"
                aria-labelledby={timerLabelId}
                aria-describedby={`${timerLabelId}-full`}
                className="text-xl font-bold tabular-nums"
                data-testid="exam-timer"
              >
                {formatClock(remaining)}
              </span>
              <span id={`${timerLabelId}-full`} className="sr-only">
                {timeLeftText(remaining)}
              </span>
            </div>
            <Button variant="accent" size="sm" onClick={() => setConfirmOpen(true)} disabled={busy} data-testid="open-submit">
              Submit exam
            </Button>
          </div>
        </div>
      </div>

      {autosave.status === "error" ? (
        <Alert tone="warning" live={false}>
          Your latest answers are not saved yet (no connection). Keep this page open; we keep retrying and they are also kept in
          this browser tab.
        </Alert>
      ) : null}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <section
          aria-labelledby="exam-question-heading"
          className="min-w-0 rounded-lg border border-border bg-surface p-5 shadow-card sm:p-6"
        >
          {q ? (
            <>
              <h2
                id="exam-question-heading"
                ref={headingRef}
                tabIndex={-1}
                className="text-lg font-bold focus:outline-none"
                data-testid="question-heading"
              >
                Question {index + 1} of {total}
              </h2>
              <fieldset key={q.id} role="radiogroup" className="mt-3 min-w-0" data-testid="question" data-question-id={q.id}>
                <legend className="w-full min-w-0 text-base break-words text-ink">
                  <span className="block font-semibold">{q.text}</span>
                  {q.textHi ? (
                    <span lang="hi" className="mt-1 block text-ink-soft">
                      {q.textHi}
                    </span>
                  ) : null}
                </legend>
                <div className="mt-4 space-y-3">
                  {q.options.map((opt, i) => {
                    const checked = selected === i;
                    return (
                      <label
                        key={i}
                        className={cn(
                          "flex min-h-11 cursor-pointer items-start gap-3 rounded-md border-2 p-3 break-words transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-500",
                          checked ? "border-brand-600 bg-brand-50" : "border-border hover:border-brand-200 hover:bg-muted",
                        )}
                      >
                        <input
                          type="radio"
                          name="answer"
                          value={i}
                          checked={checked}
                          disabled={busy}
                          onChange={() => autosave.setAnswer(q.id, i)}
                          className="mt-1 size-5 shrink-0 accent-brand-600"
                        />
                        <span className="min-w-0">
                          <span className="font-heading font-semibold" aria-hidden="true">
                            {OPTION_LETTERS[i] ?? i + 1}.{" "}
                          </span>
                          {opt}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              {selected !== null ? (
                <button
                  type="button"
                  onClick={() => autosave.setAnswer(q.id, null)}
                  disabled={busy}
                  className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-brand-700 hover:underline"
                >
                  Clear my answer
                </button>
              ) : null}
              <div className="mt-5 flex flex-wrap justify-between gap-3 border-t border-border pt-4">
                <Button
                  variant="outline"
                  onClick={() => goTo(index - 1)}
                  disabled={index === 0 || busy}
                  leftIcon={<Icon name="chevronLeft" size={18} />}
                >
                  Previous
                </Button>
                {index < total - 1 ? (
                  <Button onClick={() => goTo(index + 1)} disabled={busy} rightIcon={<Icon name="chevronRight" size={18} />}>
                    Next
                  </Button>
                ) : (
                  <Button variant="accent" onClick={() => setConfirmOpen(true)} disabled={busy}>
                    Finish and submit
                  </Button>
                )}
              </div>
            </>
          ) : null}
        </section>

        <aside className="min-w-0 space-y-4">
          <nav aria-label="Question palette" className="rounded-lg border border-border bg-surface p-4 shadow-card">
            <h2 className="text-base font-bold">Questions</h2>
            <p id={paletteHelpId} className="mt-1 text-sm text-ink-soft" data-testid="answered-count">
              {answered} of {total} answered
            </p>
            <ol className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-2" aria-describedby={paletteHelpId}>
              {questions.map((item, i) => {
                const isAnswered = autosave.answers[item.id] !== null && autosave.answers[item.id] !== undefined;
                const current = i === index;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => goTo(i)}
                      disabled={busy}
                      aria-current={current ? "step" : undefined}
                      aria-label={`Question ${i + 1}, ${isAnswered ? "answered" : "not answered"}${current ? ", current" : ""}`}
                      data-testid="palette-item"
                      data-state={isAnswered ? "answered" : "unanswered"}
                      className={cn(
                        "flex size-11 w-full items-center justify-center rounded-md border-2 font-heading text-sm font-semibold tabular-nums",
                        isAnswered
                          ? "border-brand-600 bg-brand-600 text-white"
                          : "border-border-strong bg-surface text-navy-900 hover:bg-muted",
                        current && "ring-3 ring-accent-400 ring-offset-2",
                      )}
                    >
                      {i + 1}
                    </button>
                  </li>
                );
              })}
            </ol>
            <ul className="mt-3 space-y-1 text-xs text-ink-soft">
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block size-3 rounded-sm bg-brand-600" /> Answered
              </li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block size-3 rounded-sm border-2 border-border-strong" /> Not answered
              </li>
              <li className="flex items-center gap-2">
                <span aria-hidden="true" className="inline-block size-3 rounded-sm ring-2 ring-accent-400" /> Current question
              </li>
            </ul>
          </nav>
          <div className="rounded-lg border border-border bg-surface p-4 text-sm text-ink-soft shadow-card">
            <p>
              Answers are saved automatically. The timer keeps running if you leave this page; the exam is submitted automatically
              when time runs out.
            </p>
            <Link
              href="/dashboard/exams"
              onClick={() => autosave.flush()}
              className="mt-2 inline-flex min-h-11 items-center gap-1 font-semibold text-brand-700 hover:underline"
            >
              <Icon name="chevronLeft" size={16} />
              Leave the exam page
            </Link>
          </div>
        </aside>
      </div>

      {confirmOpen ? (
        <Dialog
          title="Submit your exam?"
          description="After you submit you cannot change your answers. You have only one attempt."
          onClose={() => setConfirmOpen(false)}
          busy={phase === "submitting"}
        >
          <div className="space-y-4">
            <dl className="grid grid-cols-2 gap-3" data-testid="submit-summary">
              <div className="rounded-md bg-success-50 p-3">
                <dt className="text-sm text-ink-soft">Answered</dt>
                <dd className="font-heading text-2xl font-bold text-success-700 tabular-nums" data-testid="submit-answered">
                  {answered}
                </dd>
              </div>
              <div className="rounded-md bg-warning-50 p-3">
                <dt className="text-sm text-ink-soft">Not answered</dt>
                <dd className="font-heading text-2xl font-bold text-warning-700 tabular-nums" data-testid="submit-unanswered">
                  {unanswered}
                </dd>
              </div>
            </dl>
            {unanswered > 0 ? (
              <p className="text-sm text-ink">
                {unanswered} {unanswered === 1 ? "question is" : "questions are"} not answered and will get no marks.
              </p>
            ) : null}
            <p className="text-sm text-ink-soft">Time left: {timeLeftText(remaining)}</p>
            {submitError ? <Alert tone="error">{submitError}</Alert> : null}
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setConfirmOpen(false)} disabled={phase === "submitting"}>
                Keep answering
              </Button>
              <Button
                type="button"
                variant="accent"
                loading={phase === "submitting"}
                onClick={() => submit("manual")}
                data-testid="confirm-submit"
              >
                Submit exam
              </Button>
            </div>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
