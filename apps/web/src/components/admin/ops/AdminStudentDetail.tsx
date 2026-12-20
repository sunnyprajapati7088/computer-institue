"use client";

import type { AdminStudentDetailDto } from "@vc/shared";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AdmissionStatusBadge } from "@/components/admission/AdmissionStatusBadge";
import { CertificateStatusBadge } from "@/components/certificates/CertificateStatusBadge";
import { ResultBadge } from "@/components/exam/ResultBadge";
import { Avatar } from "@/components/portal/Avatar";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { apiPost } from "@/lib/api";
import { formatDate, formatDay, maskAadhaar } from "@/lib/admission";
import { formatPhone } from "@/lib/phone";
import { DataTable, TD } from "../table/DataTable";
import { QueryError } from "../table/QueryError";
import { LockedBadge } from "./AdminStudents";
import { ConfirmDialog } from "./ConfirmDialog";
import { writeError } from "./errors";
import { Notice } from "./Notice";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] gap-2 border-b border-border py-2 last:border-0">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="min-w-0 font-medium break-words text-ink">{children}</dd>
    </div>
  );
}

const GENDER: Record<string, string> = { MALE: "Male", FEMALE: "Female", OTHER: "Other" };

/** /admin/students/[id]: profile (masked Aadhaar, photo), admissions, results, certificates, Unlock account. */
export function AdminStudentDetail({ id }: { id: string }) {
  const { data, error, errorStatus, reload, setData } = usePortalQuery<AdminStudentDetailDto>(`/admin/students/${encodeURIComponent(id)}`);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const back = (
    <Link href="/admin/students" className="inline-flex min-h-11 items-center gap-1 font-heading text-sm font-semibold text-brand-700 hover:underline">
      <Icon name="chevronLeft" size={16} />
      All students
    </Link>
  );

  if (error) {
    return (
      <div className="space-y-4">
        {back}
        <QueryError error={errorStatus === 404 ? "This student does not exist." : error} status={errorStatus} onRetry={reload} notFoundTitle="Student not found" />
      </div>
    );
  }

  async function unlock() {
    if (busy || !data) return;
    setBusy(true);
    setActionError(null);
    try {
      await apiPost(`/admin/students/${encodeURIComponent(data.id)}/unlock`);
      setData({ ...data, locked: false });
      setConfirm(false);
      setNotice(`${data.fullName}'s account has been unlocked. They can sign in again.`);
    } catch (err) {
      const e = writeError(err);
      if (e) setActionError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        {back}
        <div className="flex flex-wrap items-center gap-4">
          {data ? <Avatar src={data.photoUrl} name={data.fullName} size={72} /> : <Skeleton className="size-18 rounded-full" />}
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-bold sm:text-3xl">{data ? data.fullName : <Skeleton inline className="h-8 w-56 max-w-full" />}</h1>
            {data ? (
              <p className="flex flex-wrap items-center gap-2 text-ink-soft">
                <span className="tabular-nums">Reg No {data.regNo}</span>
                <LockedBadge locked={data.locked} />
              </p>
            ) : null}
          </div>
          {data?.locked ? (
            <Button variant="outline" leftIcon={<Icon name="lock" size={16} />} onClick={() => setConfirm(true)} data-testid="unlock-account">
              Unlock account
            </Button>
          ) : null}
        </div>
      </div>

      <Notice message={notice} />

      {!data ? (
        <Card className="space-y-3">
          {[1, 2, 3, 4, 5].map((n) => (
            <Skeleton key={n} className="h-6 w-full" />
          ))}
        </Card>
      ) : (
        <>
          <Card padding="lg">
            <h2 className="mb-2 text-lg font-bold">Profile</h2>
            {/* Two columns, each its own <dl>: a <dl> may only hold <div>s that directly contain <dt>/<dd>. */}
            <div className="grid grid-cols-[minmax(0,1fr)] gap-x-8 md:grid-cols-[repeat(2,minmax(0,1fr))]">
              <dl>
                <Row label="Father's name">{data.fatherName}</Row>
                {data.motherName ? <Row label="Mother's name">{data.motherName}</Row> : null}
                <Row label="Date of birth">{formatDay(data.dob)}</Row>
                <Row label="Gender">{GENDER[data.gender] ?? data.gender}</Row>
                <Row label="Aadhaar">
                  <span className="tabular-nums" data-testid="aadhaar-masked">
                    {maskAadhaar(data.aadhaarMasked)}
                  </span>
                </Row>
              </dl>
              <dl>
                <Row label="Email">
                  <a href={`mailto:${data.email}`} className="break-all text-brand-700 hover:underline">
                    {data.email}
                  </a>
                </Row>
                <Row label="Mobile">
                  <a href={`tel:+91${data.mobile}`} className="text-brand-700 tabular-nums hover:underline">
                    {formatPhone(data.mobile)}
                  </a>
                </Row>
                <Row label="Address">
                  {data.address}, {data.district}, {data.state} {data.pincode}
                </Row>
                <Row label="Registered">{formatDate(data.createdAt)}</Row>
                <Row label="Email verified">{data.emailVerifiedAt ? formatDate(data.emailVerifiedAt) : "Not verified"}</Row>
              </dl>
            </div>
          </Card>

          <section aria-labelledby="st-admissions" className="space-y-3">
            <h2 id="st-admissions" className="text-lg font-bold">
              Admissions
            </h2>
            {data.admissionsList.length === 0 ? (
              <p className="text-ink-soft">No admissions yet.</p>
            ) : (
              <DataTable caption="Admissions of this student" columns={["Admission No", "Course", "Applied", "Status"]} testId="student-admissions">
                {data.admissionsList.map((a) => (
                  <tr key={a.id}>
                    <th scope="row" className={`${TD} font-semibold tabular-nums`}>
                      <Link href={`/admin/admissions/${encodeURIComponent(a.id)}`} className="text-brand-700 hover:underline">
                        {a.admissionNo}
                      </Link>
                    </th>
                    <td className={TD}>{a.courseName}</td>
                    <td className={`${TD} whitespace-nowrap`}>{formatDate(a.createdAt)}</td>
                    <td className={TD}>
                      <AdmissionStatusBadge status={a.status} />
                    </td>
                  </tr>
                ))}
              </DataTable>
            )}
          </section>

          <section aria-labelledby="st-results" className="space-y-3">
            <h2 id="st-results" className="text-lg font-bold">
              Exam results
            </h2>
            {data.results.length === 0 ? (
              <p className="text-ink-soft">No finished exams yet.</p>
            ) : (
              <DataTable caption="Exam results of this student" columns={["Course", "Marks", "Percent", "Grade", "Result", "Date"]} testId="student-results">
                {data.results.map((r) => (
                  <tr key={r.attemptId}>
                    <th scope="row" className={`${TD} font-semibold`}>
                      {r.courseName}
                    </th>
                    <td className={`${TD} tabular-nums`}>
                      {r.score}/{r.total}
                    </td>
                    <td className={`${TD} tabular-nums`}>{r.percent}%</td>
                    <td className={TD}>{r.grade}</td>
                    <td className={TD}>
                      <ResultBadge passed={r.passed} />
                    </td>
                    <td className={`${TD} whitespace-nowrap`}>{formatDate(r.submittedAt)}</td>
                  </tr>
                ))}
              </DataTable>
            )}
          </section>

          <section aria-labelledby="st-certs" className="space-y-3">
            <h2 id="st-certs" className="text-lg font-bold">
              Certificates
            </h2>
            {data.certificates.length === 0 ? (
              <p className="text-ink-soft">No certificates yet.</p>
            ) : (
              <DataTable caption="Certificates of this student" columns={["Certificate No", "Course", "Grade", "Available from", "Status"]} testId="student-certificates">
                {data.certificates.map((c) => (
                  <tr key={c.id}>
                    <th scope="row" className={`${TD} font-semibold tabular-nums`}>
                      {c.certNo}
                    </th>
                    <td className={TD}>{c.courseName}</td>
                    <td className={TD}>{c.grade}</td>
                    <td className={`${TD} whitespace-nowrap`}>{formatDate(c.availableAt)}</td>
                    <td className={TD}>
                      <CertificateStatusBadge status={c.status} />
                    </td>
                  </tr>
                ))}
              </DataTable>
            )}
          </section>
        </>
      )}

      {confirm && data ? (
        <ConfirmDialog
          title="Unlock this account?"
          confirmLabel="Unlock account"
          busyLabel="Unlocking…"
          busy={busy}
          error={actionError}
          onConfirm={unlock}
          onClose={() => {
            setConfirm(false);
            setActionError(null);
          }}
        >
          {data.fullName} ({data.regNo}) was locked after too many wrong passwords. Unlocking clears the failed attempts so they can sign in
          again straight away.
        </ConfirmDialog>
      ) : null}
    </div>
  );
}
