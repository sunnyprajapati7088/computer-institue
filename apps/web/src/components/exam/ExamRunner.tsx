"use client";

import type { AttemptDto, ResultDto } from "@vc/shared";
import { useCallback, useEffect, useState } from "react";
import { PortalError } from "@/components/portal/PortalError";
import { isUnauthenticated, redirectToLogin } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiGet, isApiRequestError } from "@/lib/api";
import { clearExamStorage, clockOffset, readPosition, remainingMs, restoreAnswers } from "@/lib/exam";
import { ExamResultView } from "./ExamResultView";
import { ExamSession, type ExamSessionInit } from "./ExamSession";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string; status: number | null }
  | { kind: "running"; attempt: AttemptDto; init: ExamSessionInit }
  | { kind: "result"; result: ResultDto; fresh: boolean };

/** Builds the runner's starting state the moment the attempt arrives (clock offset measured right here). */
export function prepareAttempt(attempt: AttemptDto, clientNow: number): State {
  if (attempt.status !== "IN_PROGRESS" || attempt.result) {
    clearExamStorage(attempt.id);
    if (attempt.result) return { kind: "result", result: attempt.result, fresh: false };
    return { kind: "error", message: "The result of this exam is not available yet. Please try again in a moment.", status: null };
  }
  if (attempt.questions.length === 0) {
    return { kind: "error", message: "This exam has no questions. Please contact the institute.", status: null };
  }
  const offset = clockOffset(attempt.serverNow, clientNow);
  const { answers, pending } = restoreAnswers(attempt);
  return {
    kind: "running",
    attempt,
    init: {
      answers,
      pending,
      offset,
      index: Math.min(readPosition(attempt.id), attempt.questions.length - 1),
      remaining: remainingMs(attempt.deadlineAt, offset, clientNow),
    },
  };
}

/**
 * /dashboard/exams/attempt/[id]: GET /me/attempts/:id. IN_PROGRESS → the exam (refresh continues where it was,
 * with the same deadline and the answers saved so far); SUBMITTED / EXPIRED → the result.
 */
export function ExamRunner({ id }: { id: string }) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    apiGet<AttemptDto>(`/me/attempts/${encodeURIComponent(id)}`, { signal: ctrl.signal })
      .then((a) => setState(prepareAttempt(a, Date.now())))
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        if (isUnauthenticated(err)) return redirectToLogin();
        setState({
          kind: "error",
          status: isApiRequestError(err) ? err.status : null,
          message: isApiRequestError(err) ? err.message : "Could not load your exam. Please try again.",
        });
      });
    return () => ctrl.abort();
  }, [id, tick]);

  const reload = useCallback(() => {
    setState({ kind: "loading" });
    setTick((t) => t + 1);
  }, []);

  const onFinished = useCallback((result: ResultDto) => setState({ kind: "result", result, fresh: true }), []);

  if (state.kind === "loading") {
    return (
      <Card padding="lg" className="space-y-4" aria-busy="true">
        <span className="sr-only">Loading your exam…</span>
        <Skeleton className="h-7 w-2/3" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </Card>
    );
  }
  if (state.kind === "error") {
    if (state.status === 404) {
      return (
        <div className="space-y-4">
          <h1 className="text-2xl font-bold">Exam not found</h1>
          <Alert tone="error">This exam attempt does not exist or is not yours.</Alert>
          <Button href="/dashboard/exams" variant="outline">
            Back to Online Examination
          </Button>
        </div>
      );
    }
    return <PortalError message={state.message} onRetry={reload} />;
  }
  if (state.kind === "result") return <ExamResultView result={state.result} focusOnMount={state.fresh} />;
  return <ExamSession attempt={state.attempt} init={state.init} onFinished={onFinished} />;
}
