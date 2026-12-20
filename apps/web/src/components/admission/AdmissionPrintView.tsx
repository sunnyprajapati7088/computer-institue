"use client";

import type { AdmissionDetailDto } from "@vc/shared";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { PortalError } from "@/components/portal/PortalError";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { AdmissionPrintLayout } from "./AdmissionPrintLayout";
import { PrintButton } from "./PrintButton";

/** Placeholder with the sheet's shape (no layout jump when the form arrives). */
export function PrintSheetSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[210mm] space-y-4 rounded-lg border border-border bg-surface p-4 shadow-card sm:p-8" aria-hidden="true">
      <Skeleton className="mx-auto h-8 w-3/4" />
      <Skeleton className="mx-auto h-4 w-1/2" />
      <Skeleton className="mx-auto h-7 w-56" />
      <div className="flex gap-4">
        <div className="flex-1 space-y-3">
          {[1, 2, 3, 4].map((n) => (
            <Skeleton key={n} className="h-6 w-full" />
          ))}
        </div>
        <Skeleton className="h-36 w-28 rounded-none" />
      </div>
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <Skeleton key={n} className="h-6 w-full" />
      ))}
    </div>
  );
}

/**
 * /dashboard/admission/[id]/print: GET /me/admissions/:id → the A4 form with a Print / Save as PDF button.
 * ?created=1 (right after applying) shows a success message, which takes focus so screen readers hear it.
 */
export function AdmissionPrintView({ id }: { id: string }) {
  const { data, error, errorStatus, reload } = usePortalQuery<AdmissionDetailDto>(`/me/admissions/${encodeURIComponent(id)}`);
  const [created, setCreated] = useState(false);
  const noticeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the URL after mount
    setCreated(new URLSearchParams(window.location.search).get("created") === "1");
  }, []);

  useEffect(() => {
    if (created && data) noticeRef.current?.focus();
  }, [created, data]);

  if (errorStatus === 404) {
    return (
      <div className="space-y-4">
        <Alert tone="error" title="Admission form not found">
          This admission does not exist or does not belong to your account.
        </Alert>
        <Button href="/dashboard/admission" variant="outline" leftIcon={<Icon name="chevronLeft" size={16} />}>
          Back to My Admission
        </Button>
      </div>
    );
  }
  if (error) return <PortalError message={error} onRetry={reload} />;

  return (
    <div className="space-y-5 print:space-y-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/dashboard/admission"
          className="inline-flex min-h-11 items-center gap-1 font-heading text-sm font-semibold text-brand-700 hover:underline"
        >
          <Icon name="chevronLeft" size={16} />
          My Admission
        </Link>
        {data ? <PrintButton /> : null}
      </div>

      {created && data ? (
        <div ref={noticeRef} tabIndex={-1} className="focus:outline-none print:hidden">
          <Alert tone="success" title="Your admission form has been submitted.">
            Admission No <strong className="tabular-nums">{data.admissionNo}</strong>. The institute will review it; you can see the
            status under My Admission. Print this form (or save it as PDF), sign it and bring it with the fee to the institute.
          </Alert>
        </div>
      ) : null}

      <div aria-busy={!data || undefined}>{data ? <AdmissionPrintLayout admission={data} /> : <PrintSheetSkeleton />}</div>

      {data ? (
        <p className="text-center text-sm text-ink-soft print:hidden">
          Tip: in the print dialog choose paper size A4 and turn off “Headers and footers”.
        </p>
      ) : null}
    </div>
  );
}
