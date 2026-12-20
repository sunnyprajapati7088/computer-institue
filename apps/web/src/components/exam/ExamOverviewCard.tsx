"use client";

import type { ExamSummaryDto } from "@vc/shared";
import Link from "next/link";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDate } from "@/lib/admission";
import { formatPercent } from "@/lib/exam";
import { attemptHref } from "./MyExams";
import { ResultBadge } from "./ResultBadge";

/** Exam to show first: one in progress, else one ready to start. */
const nextExam = (list: ExamSummaryDto[]) =>
  list.find((e) => e.state === "IN_PROGRESS" && e.attemptId) ?? list.find((e) => e.state === "AVAILABLE");

const latestFinished = (list: ExamSummaryDto[]) =>
  list
    .filter((e) => e.state === "FINISHED" && e.result)
    .sort((a, b) => Date.parse(b.result!.submittedAt) - Date.parse(a.result!.submittedAt))[0];

/**
 * Dashboard "Online Examination" card: the next exam to take (or continue), else the latest result.
 * `enabled` delays the request until the dashboard itself has loaded (one cold-start wait, one 401 at most).
 */
export function ExamOverviewCard({ enabled }: { enabled: boolean }) {
  const { data, error } = usePortalQuery<ExamSummaryDto[]>(enabled ? "/me/exams" : null);
  const next = data ? nextExam(data) : undefined;
  const latest = data ? latestFinished(data) : undefined;

  return (
    <Card padding="lg" data-testid="exam-overview">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Online Examination</h2>
        <Link href="/dashboard/exams" prefetch={false} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
          All exams
          <Icon name="arrowRight" size={16} />
        </Link>
      </div>
      {error ? (
        <p className="text-sm text-ink-soft">Could not load your exams right now. Open Online Examination to try again.</p>
      ) : !data ? (
        <div className="space-y-3">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-11 w-36" />
        </div>
      ) : next ? (
        <div className="space-y-3">
          <p className="font-semibold text-ink">{next.courseName}</p>
          <p className="text-sm text-ink-soft">
            {next.state === "IN_PROGRESS"
              ? "Your exam has started and the timer is running."
              : `${next.durationMin} minutes · ${next.questionCount} questions · pass mark ${formatPercent(next.passPercent)} · one attempt`}
          </p>
          {next.state === "IN_PROGRESS" && next.attemptId ? (
            <Button href={attemptHref(next.attemptId)} variant="accent" size="sm" rightIcon={<Icon name="arrowRight" size={16} />}>
              Continue exam
            </Button>
          ) : (
            <Button href="/dashboard/exams" variant="accent" size="sm" rightIcon={<Icon name="arrowRight" size={16} />}>
              Go to exam
            </Button>
          )}
        </div>
      ) : latest?.result ? (
        <div className="space-y-3">
          <p className="font-semibold text-ink">Latest result: {latest.courseName}</p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <ResultBadge passed={latest.result.passed} />
            <span>
              Score <strong className="tabular-nums">{latest.result.score} / {latest.result.total}</strong>
            </span>
            <span className="tabular-nums">{formatPercent(latest.result.percent)}</span>
            <span>
              Grade <strong>{latest.result.grade}</strong>
            </span>
          </div>
          <p className="text-sm text-ink-soft">Result on {formatDate(latest.result.submittedAt)}</p>
          <Button href="/dashboard/results" variant="outline" size="sm">
            View results
          </Button>
        </div>
      ) : (
        <div className="space-y-3 text-sm text-ink-soft">
          <p>
            {data.length > 0
              ? "Your exam is not open yet. The institute opens it when your batch is ready."
              : "Your online exam appears here once your admission is approved."}
          </p>
          <Button href={data.length > 0 ? "/dashboard/exams" : "/dashboard/admission"} variant="outline" size="sm">
            {data.length > 0 ? "Online Examination" : "My Admission"}
          </Button>
        </div>
      )}
    </Card>
  );
}
