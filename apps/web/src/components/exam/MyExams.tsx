"use client";

import { EXAM_RULES, type AttemptDto, type ExamState, type ExamSummaryDto } from "@vc/shared";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PortalError } from "@/components/portal/PortalError";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDate } from "@/lib/admission";
import { formatPercent, timeLeftText } from "@/lib/exam";
import { ResultBadge } from "./ResultBadge";
import { StartExamDialog } from "./StartExamDialog";

export const attemptHref = (attemptId: string) => `/dashboard/exams/attempt/${encodeURIComponent(attemptId)}`;

export const EXAM_STATE_META: Record<ExamState, { label: string; tone: BadgeTone }> = {
  AVAILABLE: { label: "Ready to start", tone: "brand" },
  IN_PROGRESS: { label: "In progress", tone: "warning" },
  FINISHED: { label: "Finished", tone: "success" },
  UNAVAILABLE: { label: "Not available yet", tone: "neutral" },
};

/** Client clock, refreshed every `everyMs` (null before the first tick, so server and client render the same). */
export function useNow(everyMs = 15_000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, everyMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [everyMs]);
  return now;
}

function TimeLeft({ deadlineAt }: { deadlineAt?: string }) {
  const now = useNow();
  if (!deadlineAt || now === null) return null;
  const ms = Date.parse(deadlineAt) - now;
  if (!Number.isFinite(ms)) return null;
  return (
    <p className="text-sm font-semibold text-warning-700" data-testid="exam-time-left">
      {ms > 0 ? `About ${timeLeftText(Math.ceil(ms / 60_000) * 60_000)} left` : "Time is up: open the exam to see your result"}
    </p>
  );
}

function ExamCard({ exam, onStart }: { exam: ExamSummaryDto; onStart: (e: ExamSummaryDto) => void }) {
  const meta = EXAM_STATE_META[exam.state];
  const r = exam.result;
  return (
    <Card className="space-y-4" data-testid="exam-card" data-state={exam.state}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">{exam.courseName}</h2>
          <p className="text-sm text-ink-soft">
            Admission No <span className="font-semibold text-ink tabular-nums">{exam.admissionNo}</span>
          </p>
        </div>
        <Badge tone={meta.tone} data-testid="exam-state">
          {meta.label}
        </Badge>
      </div>

      <dl className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-2 text-sm">
        <div className="rounded-md bg-muted p-2.5">
          <dt className="text-ink-soft">Duration</dt>
          <dd className="font-semibold text-ink">{exam.durationMin} min</dd>
        </div>
        <div className="rounded-md bg-muted p-2.5">
          <dt className="text-ink-soft">Questions</dt>
          <dd className="font-semibold text-ink tabular-nums">{exam.questionCount}</dd>
        </div>
        <div className="rounded-md bg-muted p-2.5">
          <dt className="text-ink-soft">Pass mark</dt>
          <dd className="font-semibold text-ink">{formatPercent(exam.passPercent)}</dd>
        </div>
      </dl>

      {exam.state === "AVAILABLE" ? (
        <div className="space-y-3">
          <p className="text-sm text-ink-soft">You can take this exam once. Read the rules before you start.</p>
          <Button variant="accent" onClick={() => onStart(exam)} leftIcon={<Icon name="fileText" size={18} />} aria-label={`Start exam: ${exam.courseName}`}>
            Start exam
          </Button>
        </div>
      ) : exam.state === "IN_PROGRESS" && exam.attemptId ? (
        <div className="space-y-3">
          <TimeLeft deadlineAt={exam.deadlineAt} />
          <p className="text-sm text-ink-soft">Your exam has started and the timer is running. Your saved answers are waiting.</p>
          <Button href={attemptHref(exam.attemptId)} variant="accent" rightIcon={<Icon name="arrowRight" size={18} />} aria-label={`Continue exam: ${exam.courseName}`}>
            Continue exam
          </Button>
        </div>
      ) : exam.state === "FINISHED" && r ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="exam-result-summary">
            <ResultBadge passed={r.passed} />
            <span className="text-sm">
              Score <strong className="tabular-nums">{r.score} / {r.total}</strong>
            </span>
            <span className="text-sm">
              <strong className="tabular-nums">{formatPercent(r.percent)}</strong>
            </span>
            <span className="text-sm">
              Grade <strong>{r.grade}</strong>
            </span>
          </div>
          <p className="text-sm text-ink-soft">
            {r.status === "EXPIRED" ? "Time ran out; your saved answers were marked. " : ""}Result on {formatDate(r.submittedAt)}.
          </p>
          <Button href="/dashboard/results" variant="outline" size="sm" leftIcon={<Icon name="trendingUp" size={16} />}>
            View results
          </Button>
        </div>
      ) : (
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          <Icon name="clock" size={16} />
          Exam not available yet. The institute will open it when your batch is ready.
        </p>
      )}
    </Card>
  );
}

/** /dashboard/exams: one card per exam of an approved admission (GET /me/exams). */
export function MyExams() {
  const { data, error, loading, reload } = usePortalQuery<ExamSummaryDto[]>("/me/exams");
  const [starting, setStarting] = useState<ExamSummaryDto | null>(null);
  const router = useRouter();

  function onStarted(attempt: AttemptDto) {
    router.push(attemptHref(attempt.id));
  }

  return (
    <div className="space-y-6" aria-busy={loading || undefined}>
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">
          Online Examination
        </h1>
        <p lang="hi" className="text-ink-soft">
          ऑनलाइन परीक्षा
        </p>
      </div>

      <Alert tone="info" live={false}>
        Each exam is timed (usually {EXAM_RULES.durationMinutes} minutes) with multiple-choice questions. You need{" "}
        {EXAM_RULES.passPercent}% to pass, and you get one attempt.
      </Alert>

      {error ? (
        <PortalError message={error} onRetry={reload} />
      ) : !data ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[repeat(2,minmax(0,1fr))]">
          {[1, 2].map((n) => (
            <Card key={n} className="space-y-3">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-11 w-36" />
            </Card>
          ))}
        </div>
      ) : data.length === 0 ? (
        <Card padding="lg" className="text-center" data-testid="exams-empty">
          <Icon name="fileText" size={40} className="mx-auto text-brand-700" />
          <h2 className="mt-3 text-xl font-bold">No exams for you yet</h2>
          <p className="mx-auto mt-2 max-w-md text-ink-soft">
            Your online exam appears here once the institute has approved your admission for a course. Check the status of
            your application on My Admission.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button href="/dashboard/admission" variant="accent">
              Go to My Admission
            </Button>
          </div>
        </Card>
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[repeat(2,minmax(0,1fr))]">
          {data.map((e) => (
            <li key={`${e.examId}:${e.admissionId}`} className="min-w-0">
              <ExamCard exam={e} onStart={setStarting} />
            </li>
          ))}
        </ul>
      )}

      {starting ? (
        <StartExamDialog
          exam={starting}
          onClose={() => setStarting(null)}
          onStarted={onStarted}
          onConflict={reload}
        />
      ) : null}
    </div>
  );
}
