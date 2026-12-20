"use client";

import { EXAM_RULES, type ResultDto } from "@vc/shared";
import Link from "next/link";
import { PortalError } from "@/components/portal/PortalError";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDate } from "@/lib/admission";
import { formatPercent } from "@/lib/exam";
import { ResultBadge } from "./ResultBadge";

/** /dashboard/results: GET /me/results (finished attempts, newest first). */
export function MyResults() {
  const { data, error, loading, reload } = usePortalQuery<ResultDto[]>("/me/results");

  return (
    <div className="space-y-6" aria-busy={loading || undefined}>
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">Examination Results</h1>
        <p lang="hi" className="text-ink-soft">
          परीक्षा परिणाम
        </p>
      </div>

      {error ? (
        <PortalError message={error} onRetry={reload} />
      ) : !data ? (
        <Card className="space-y-3">
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-8 w-full" />
          ))}
        </Card>
      ) : data.length === 0 ? (
        <Card padding="lg" className="text-center" data-testid="results-empty">
          <Icon name="trendingUp" size={40} className="mx-auto text-brand-700" />
          <h2 className="mt-3 text-xl font-bold">No results yet</h2>
          <p className="mx-auto mt-2 max-w-md text-ink-soft">
            Your marks and grade appear here as soon as you finish an online exam.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button href="/dashboard/exams" variant="accent">
              Go to Online Examination
            </Button>
          </div>
        </Card>
      ) : (
        <>
          <Card padding="none" className="relative overflow-hidden">
            {/* Keyboard users can scroll the wide table (focusable region with a name). */}
            <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Examination results table (scrolls sideways on small screens)">
              <table className="w-full min-w-[40rem] text-left text-sm" data-testid="results-table">
                <caption className="sr-only">Your examination results, newest first</caption>
                <thead className="bg-muted text-ink-soft">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">Course</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Date</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Score</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Percentage</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Grade</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((r) => (
                    <tr key={r.attemptId} className="border-t border-border" data-testid="result-row">
                      <th scope="row" className="px-4 py-3 font-semibold text-navy-900">
                        {r.courseName}
                        {r.status === "EXPIRED" ? <span className="block text-xs font-normal text-ink-soft">Time ran out; saved answers marked</span> : null}
                      </th>
                      <td className="px-4 py-3 whitespace-nowrap">{formatDate(r.submittedAt)}</td>
                      <td className="px-4 py-3 tabular-nums whitespace-nowrap">
                        {r.score} / {r.total}
                      </td>
                      <td className="px-4 py-3 tabular-nums">{formatPercent(r.percent)}</td>
                      <td className="px-4 py-3 font-semibold">{r.grade}</td>
                      <td className="px-4 py-3">
                        <ResultBadge passed={r.passed} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <p className="text-sm text-ink-soft">
            Pass mark {EXAM_RULES.passPercent}%. Certificates for passed exams are available about {EXAM_RULES.certificateDelayDays}{" "}
            days after the result; find them under{" "}
            <Link href="/dashboard/certificates" prefetch={false} className="font-semibold text-brand-700 hover:underline">
              My Certificates
            </Link>
            .
          </p>
        </>
      )}
    </div>
  );
}
