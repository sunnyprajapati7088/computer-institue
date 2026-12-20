"use client";

import type { CertificateDto, ResultDto } from "@vc/shared";
import { EXAM_RULES } from "@vc/shared";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { formatDate } from "@/lib/admission";
import { certificateHref } from "@/lib/certificate";
import { certificateDate, formatDateTime, formatPercent } from "@/lib/exam";
import { ResultBadge } from "./ResultBadge";

function Stat({ label, value, testId }: { label: string; value: React.ReactNode; testId: string }) {
  return (
    <div className="rounded-md border border-border bg-canvas p-4">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="mt-1 font-heading text-2xl font-bold text-navy-900 tabular-nums" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

const myCertificatesLink = (
  <Link href="/dashboard/certificates" prefetch={false} className="font-semibold text-brand-700 underline" data-testid="my-certificates-link">
    My Certificates
  </Link>
);

/**
 * "Next step: your certificate" after a pass. GET /me/certificates gives the real release date (availableAt) of the
 * certificate for this course; until it is known (or if the request fails) the estimate "about 7 days" is shown.
 */
function CertificateNextStep({ result }: { result: ResultDto }) {
  const { data } = usePortalQuery<CertificateDto[]>("/me/certificates");
  const cert = data?.find((c) => c.courseSlug === result.courseSlug);

  return (
    <div data-testid="result-certificate" data-status={cert?.status}>
      <Alert tone="success" title="Next step: your certificate" live={false}>
        {cert?.status === "AVAILABLE" ? (
          <>
            Congratulations! Your certificate <strong className="tabular-nums">{cert.certNo}</strong> is ready.{" "}
            <Link href={certificateHref(cert.id)} prefetch={false} className="font-semibold text-brand-700 underline">
              View certificate
            </Link>{" "}
            or find it under {myCertificatesLink}.
          </>
        ) : cert?.status === "PENDING" ? (
          <>
            Congratulations! Your certificate will be available on{" "}
            <strong data-testid="result-certificate-date">{formatDate(cert.availableAt)}</strong> ({EXAM_RULES.certificateDelayDays} days
            after the result). You will find it under {myCertificatesLink}.
          </>
        ) : cert?.status === "REVOKED" ? (
          <>Your certificate for this course has been revoked. Please contact the institute. Details are under {myCertificatesLink}.</>
        ) : (
          <>
            Congratulations! Your certificate will be available about {EXAM_RULES.certificateDelayDays} days after the result
            {certificateDate(result) ? ` (around ${certificateDate(result)})` : ""}. You will find it under {myCertificatesLink}.
          </>
        )}
      </Alert>
    </div>
  );
}

/**
 * Result of a finished attempt (after submit, after the timer ran out, or when a finished attempt is opened again).
 * Shows score / total, percent, grade and Passed / Failed. Correct answers are never shown (the API never sends them).
 */
export function ExamResultView({ result, focusOnMount = true }: { result: ResultDto; focusOnMount?: boolean }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusOnMount) headingRef.current?.focus();
  }, [focusOnMount]);

  const expired = result.status === "EXPIRED";
  return (
    <div className="space-y-6" data-testid="exam-result">
      <Card padding="lg" className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-wide text-brand-700 uppercase">Exam result</p>
            <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-bold focus:outline-none sm:text-3xl">
              {result.courseName}: {result.passed ? "Passed" : "Failed"}
            </h1>
            <p lang="hi" className="text-ink-soft">
              परीक्षा परिणाम
            </p>
          </div>
          <ResultBadge passed={result.passed} className="text-sm" />
        </div>

        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Score" testId="result-score" value={`${result.score} / ${result.total}`} />
          <Stat label="Percentage" testId="result-percent" value={formatPercent(result.percent)} />
          <Stat label="Grade" testId="result-grade" value={result.grade} />
          <Stat label="Pass mark" testId="result-pass-mark" value={formatPercent(result.passPercent)} />
        </dl>

        <p className="text-sm text-ink-soft">
          {expired ? "Time ran out at " : "Submitted on "}
          <span className="font-semibold text-ink">{formatDateTime(result.submittedAt)}</span>
        </p>

        {expired ? (
          <Alert tone="warning" title="Time ran out" live={false}>
            Time ran out; your saved answers were marked.
          </Alert>
        ) : null}

        {result.passed ? (
          <CertificateNextStep result={result} />
        ) : (
          <Alert tone="info" title="Next step" live={false}>
            You scored below the pass mark of {formatPercent(result.passPercent)}. Please contact the institute to ask about
            sitting the exam again.
          </Alert>
        )}

        <p className="text-xs text-ink-soft">
          For the fairness of future exams, the correct answers are not shown.
        </p>

        <div className="flex flex-wrap gap-3">
          <Button href="/dashboard/results" variant="primary" leftIcon={<Icon name="trendingUp" size={18} />}>
            View all results
          </Button>
          <Button href="/dashboard" variant="outline">
            Back to dashboard
          </Button>
        </div>
      </Card>
    </div>
  );
}
