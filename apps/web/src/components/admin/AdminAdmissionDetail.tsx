"use client";

import type { AdmissionDetailDto, AdmissionDto } from "@vc/shared";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AdmissionPrintLayout } from "@/components/admission/AdmissionPrintLayout";
import { PrintSheetSkeleton } from "@/components/admission/AdmissionPrintView";
import { PrintButton } from "@/components/admission/PrintButton";
import { PortalError } from "@/components/portal/PortalError";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { AttemptPanel } from "./AttemptPanel";
import { CertificateDialog } from "./CertificateDialogs";
import { CertificatePanel } from "./CertificatePanel";
import { NoAccess } from "./NoAccess";
import { ResetAttemptDialog } from "./ResetAttemptDialog";
import { ReviewDialog, type ReviewMode } from "./ReviewDialog";

/** /admin/admissions/[id]: the full admission form (same layout as the student's print page) + Approve / Reject + online exam attempt (reset). */
export function AdminAdmissionDetail({ id }: { id: string }) {
  const { data, error, errorStatus, reload, setData } = usePortalQuery<AdmissionDetailDto>(`/admin/admissions/${encodeURIComponent(id)}`);
  const [review, setReview] = useState<ReviewMode | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [certAction, setCertAction] = useState<"revoke" | "restore" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);

  if (errorStatus === 403) return <NoAccess />;

  const back = (
    <Link href="/admin/admissions" className="inline-flex min-h-11 items-center gap-1 font-heading text-sm font-semibold text-brand-700 hover:underline print:hidden">
      <Icon name="chevronLeft" size={16} />
      All admissions
    </Link>
  );

  if (errorStatus === 404) {
    return (
      <div className="space-y-4">
        {back}
        <Alert tone="error" title="Admission not found">
          This admission does not exist.
        </Alert>
      </div>
    );
  }
  if (error) return <PortalError message={error} onRetry={reload} />;

  function onDone(updated: AdmissionDto) {
    if (data) setData({ ...data, ...updated });
    setReview(null);
    setNotice(`Admission ${updated.admissionNo} has been ${updated.status === "APPROVED" ? "approved" : "rejected"}.`);
  }

  return (
    <div className="space-y-5 print:space-y-0">
      <div className="print:hidden">
        {back}
        <h1 className="text-2xl font-bold sm:text-3xl">
          Admission <span className="tabular-nums">{data?.admissionNo ?? ""}</span>
        </h1>
        {data ? (
          <p className="text-ink-soft">
            {data.student.fullName} · {data.course.name}
          </p>
        ) : null}
      </div>

      {data ? (
        <div className="flex flex-wrap gap-3 print:hidden">
          {data.status === "PENDING" ? (
            <>
              <Button variant="success" leftIcon={<Icon name="checkCircle" size={18} />} onClick={() => setReview("approve")}>
                Approve
              </Button>
              <Button variant="danger" leftIcon={<Icon name="xCircle" size={18} />} onClick={() => setReview("reject")}>
                Reject
              </Button>
            </>
          ) : null}
          <PrintButton variant="outline" />
        </div>
      ) : null}

      {data ? <AttemptPanel attempt={data.attempt} admissionStatus={data.status} onReset={() => setResetOpen(true)} /> : null}

      {data?.certificate ? (
        <CertificatePanel certificate={data.certificate} onRevoke={() => setCertAction("revoke")} onRestore={() => setCertAction("restore")} />
      ) : null}

      {notice ? (
        <div ref={noticeRef} tabIndex={-1} className="focus:outline-none print:hidden">
          <Alert tone="success">{notice}</Alert>
        </div>
      ) : null}

      <div aria-busy={!data || undefined}>{data ? <AdmissionPrintLayout admission={data} titleAs="h2" /> : <PrintSheetSkeleton />}</div>

      {resetOpen && data?.attempt ? (
        <ResetAttemptDialog
          attemptId={data.attempt.id}
          studentName={data.student.fullName}
          courseName={data.course.name}
          onClose={() => {
            setResetOpen(false);
            reload();
          }}
          onDone={() => {
            setResetOpen(false);
            setData({ ...data, attempt: undefined, status: data.status === "COMPLETED" ? "APPROVED" : data.status });
            setNotice(`The exam attempt of ${data.student.fullName} has been reset. The student can sit the exam again.`);
            reload();
          }}
        />
      ) : null}

      {certAction && data?.certificate ? (
        <CertificateDialog
          mode={certAction}
          target={{ id: data.certificate.id, certNo: data.certificate.certNo, studentName: data.student.fullName, courseName: data.course.name }}
          onClose={() => setCertAction(null)}
          onConflict={reload}
          onDone={(updated) => {
            setCertAction(null);
            setData({ ...data, certificate: updated });
            setNotice(`Certificate ${updated.certNo} has been ${updated.status === "REVOKED" ? "revoked" : "restored"}. The student has been notified.`);
          }}
        />
      ) : null}

      {review && data ? (
        <ReviewDialog
          mode={review}
          target={{ id: data.id, admissionNo: data.admissionNo, studentName: data.student.fullName, courseName: data.course.name }}
          onClose={() => setReview(null)}
          onDone={onDone}
          onConflict={reload}
        />
      ) : null}
    </div>
  );
}
