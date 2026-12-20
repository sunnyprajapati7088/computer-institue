"use client";

import type { SaveAnswersInput, SaveAnswersResultDto } from "@vc/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { isUnauthenticated, redirectToLogin } from "@/components/portal/usePortalQuery";
import { apiPut, isApiRequestError } from "@/lib/api";
import { AUTOSAVE_MS, retryDelay, writePending, type AnswerMap } from "@/lib/exam";

export type SaveStatus = "saved" | "saving" | "error";

/** Autosave requests give up after this long, so a retry can follow. */
const SAVE_TIMEOUT_MS = 20_000;

export const toAnswerList = (map: AnswerMap): SaveAnswersInput["answers"] =>
  Object.entries(map).map(([questionId, selectedIndex]) => ({ questionId, selectedIndex }));

/** Errors worth retrying: no connection, timeout, rate limit, server error. */
const isRetriable = (err: unknown) =>
  !isApiRequestError(err) || err.status === 0 || err.status === 408 || err.status === 429 || err.status >= 500;

export interface Autosave {
  answers: AnswerMap;
  status: SaveStatus;
  /** True while some answer has not been confirmed by the server. */
  unsaved: boolean;
  setAnswer: (questionId: string, index: number | null) => void;
  /** Save now (Next / Previous). */
  flush: () => void;
  /** Stop autosaving (submit started). */
  stop: () => void;
  /** Autosave again (a manual submit failed). */
  resume: () => void;
  /** Latest answers, including unsent ones (for submit). */
  latest: () => AnswerMap;
}

/**
 * Answers of one attempt with autosave: PUT /me/attempts/:id/answers with only the changed answers.
 * - At most one save every EXAM_RULES.autosaveSeconds after a change (batched), or right away via flush().
 * - Unsent answers are mirrored to sessionStorage, so a refresh restores them (lib/exam restoreAnswers).
 * - Network / server errors: status "error" and retry with back-off (2, 4, 8, 15, 15 … s) and when back online.
 * - 409 (deadline passed or attempt finished elsewhere) → onClosed(); 401 → login.
 */
export function useAutosave({
  attemptId,
  initialAnswers,
  initialPending,
  onServerNow,
  onClosed,
}: {
  attemptId: string;
  initialAnswers: AnswerMap;
  initialPending: AnswerMap;
  onServerNow: (serverNow: string, clientNow: number) => void;
  onClosed: () => void;
}): Autosave {
  const [answers, setAnswers] = useState<AnswerMap>(initialAnswers);
  const [status, setStatus] = useState<SaveStatus>(Object.keys(initialPending).length ? "saving" : "saved");
  const [unsaved, setUnsaved] = useState(Object.keys(initialPending).length > 0);

  const answersRef = useRef(initialAnswers);
  const pendingRef = useRef(initialPending);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  const againRef = useRef(false);
  const failuresRef = useRef(0);
  const stoppedRef = useRef(false);
  const callbacks = useRef({ onServerNow, onClosed });
  useEffect(() => {
    callbacks.current = { onServerNow, onClosed };
  });

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const send = useCallback((): Promise<void> => {
    async function run(): Promise<void> {
      if (stoppedRef.current) return;
      if (inFlightRef.current) {
        againRef.current = true;
        return;
      }
      clearTimer();
      const batch = { ...pendingRef.current };
      if (Object.keys(batch).length === 0) {
        setStatus("saved");
        setUnsaved(false);
        return;
      }
      inFlightRef.current = true;
      againRef.current = false;
      setStatus("saving");
      try {
        const res = await apiPut<SaveAnswersResultDto>(
          `/me/attempts/${encodeURIComponent(attemptId)}/answers`,
          { answers: toAnswerList(batch) },
          { timeoutMs: SAVE_TIMEOUT_MS },
        );
        if (res?.serverNow) callbacks.current.onServerNow(res.serverNow, Date.now());
        const rest = { ...pendingRef.current };
        for (const [k, v] of Object.entries(batch)) if (rest[k] === v) delete rest[k];
        pendingRef.current = rest;
        writePending(attemptId, rest);
        failuresRef.current = 0;
        inFlightRef.current = false;
        if (stoppedRef.current) return;
        if (Object.keys(rest).length === 0) {
          setStatus("saved");
          setUnsaved(false);
        } else if (againRef.current) {
          void run();
        } else {
          timerRef.current = setTimeout(() => void run(), AUTOSAVE_MS);
        }
      } catch (err) {
        inFlightRef.current = false;
        if (stoppedRef.current) return;
        if (isUnauthenticated(err)) {
          stoppedRef.current = true;
          redirectToLogin();
          return;
        }
        if (isApiRequestError(err) && err.status === 409) {
          stoppedRef.current = true;
          callbacks.current.onClosed();
          return;
        }
        if (!isRetriable(err)) {
          // e.g. 422 (a question that is not part of this attempt): this batch can never be saved; drop it.
          const rest = { ...pendingRef.current };
          for (const [k, v] of Object.entries(batch)) if (rest[k] === v) delete rest[k];
          pendingRef.current = rest;
          writePending(attemptId, rest);
          const left = Object.keys(rest).length > 0;
          setStatus(left ? "saving" : "saved");
          setUnsaved(left);
          if (left) timerRef.current = setTimeout(() => void run(), AUTOSAVE_MS);
          return;
        }
        failuresRef.current += 1;
        setStatus("error");
        timerRef.current = setTimeout(() => void run(), retryDelay(failuresRef.current));
      }
    }
    return run();
  }, [attemptId]);

  const setAnswer = useCallback(
    (questionId: string, index: number | null) => {
      if (stoppedRef.current) return;
      answersRef.current = { ...answersRef.current, [questionId]: index };
      pendingRef.current = { ...pendingRef.current, [questionId]: index };
      writePending(attemptId, pendingRef.current);
      setAnswers(answersRef.current);
      setUnsaved(true);
      if (failuresRef.current === 0) setStatus("saving");
      // Batched: the first change starts the timer; later changes ride along. A pending retry keeps its timer.
      if (!timerRef.current && !inFlightRef.current) timerRef.current = setTimeout(() => void send(), AUTOSAVE_MS);
      else if (inFlightRef.current) againRef.current = true;
    },
    [attemptId, send],
  );

  const flush = useCallback(() => {
    if (Object.keys(pendingRef.current).length > 0) void send();
  }, [send]);

  const stop = useCallback(() => {
    stoppedRef.current = true;
    clearTimer();
  }, []);

  const resume = useCallback(() => {
    stoppedRef.current = false;
    if (Object.keys(pendingRef.current).length > 0) void send();
  }, [send]);

  const latest = useCallback(() => answersRef.current, []);

  // Answers restored from sessionStorage after a refresh: send them right away.
  useEffect(() => {
    const t = setTimeout(() => {
      if (Object.keys(pendingRef.current).length > 0) void send();
    }, 0);
    return () => clearTimeout(t);
  }, [send]);

  // Back online after an error: retry at once.
  useEffect(() => {
    const onOnline = () => {
      if (failuresRef.current > 0) void send();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [send]);

  // Leaving the page inside the app: send what is left (it is also kept in sessionStorage).
  useEffect(
    () => () => {
      clearTimer();
      if (!stoppedRef.current && !inFlightRef.current && Object.keys(pendingRef.current).length > 0) {
        void apiPut(`/me/attempts/${encodeURIComponent(attemptId)}/answers`, { answers: toAnswerList(pendingRef.current) }).catch(
          () => {},
        );
      }
    },
    [attemptId],
  );

  return { answers, status, unsaved, setAnswer, flush, stop, resume, latest };
}
