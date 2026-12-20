"use client";

import type { AdmissionDto } from "@vc/shared";
import { PortalError } from "@/components/portal/PortalError";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { ADMISSION_STATUS_META, formatDate } from "@/lib/admission";
import { AdmissionStatusBadge } from "./AdmissionStatusBadge";

function AdmissionItem({ a }: { a: AdmissionDto }) {
  const meta = ADMISSION_STATUS_META[a.status];
  return (
    <Card className="space-y-3" data-testid="admission-item">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">{a.courseName}</h2>
          <p className="text-sm text-ink-soft">
            Admission No <span className="font-semibold text-ink tabular-nums">{a.admissionNo}</span>
            <span className="mx-1.5" aria-hidden="true">
              ·
            </span>
            Applied on {formatDate(a.createdAt)}
          </p>
        </div>
        <AdmissionStatusBadge status={a.status} hindi />
      </div>
      <p className="text-sm text-ink-soft">{meta.help}</p>
      {a.status === "REJECTED" && a.remarks ? (
        <p className="rounded-md border border-danger-700/25 bg-danger-50 p-3 text-sm text-ink">
          <span className="font-semibold text-danger-700">Reason: </span>
          {a.remarks}
        </p>
      ) : a.remarks ? (
        <p className="rounded-md bg-muted p-3 text-sm">
          <span className="font-semibold">Remarks: </span>
          {a.remarks}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button
          href={`/dashboard/admission/${encodeURIComponent(a.id)}/print`}
          variant="outline"
          size="sm"
          leftIcon={<Icon name="fileText" size={16} />}
          aria-label={`View / Print form for ${a.courseName} (${a.admissionNo})`}
        >
          View / Print form
        </Button>
        {a.status === "REJECTED" ? (
          <Button href={`/dashboard/admission/new?course=${encodeURIComponent(a.courseSlug)}`} variant="accent" size="sm">
            Apply again
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

/** /dashboard/admission: my admissions (GET /me/admissions, newest first) + "Apply for a course". */
export function MyAdmissions() {
  const { data, error, loading, reload } = usePortalQuery<AdmissionDto[]>("/me/admissions");

  return (
    <div className="space-y-6" aria-busy={loading || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">My Admission</h1>
          <p lang="hi" className="text-ink-soft">
            मेरा प्रवेश
          </p>
        </div>
        <Button href="/dashboard/admission/new" variant="accent" leftIcon={<Icon name="clipboard" size={18} />}>
          Apply for a course
        </Button>
      </div>

      {error ? (
        <PortalError message={error} onRetry={reload} />
      ) : !data ? (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <Card key={n} className="space-y-3">
              <Skeleton className="h-6 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-11 w-44" />
            </Card>
          ))}
        </div>
      ) : data.length === 0 ? (
        <Card padding="lg" className="text-center" data-testid="admissions-empty">
          <Icon name="clipboard" size={40} className="mx-auto text-brand-700" />
          <h2 className="mt-3 text-xl font-bold">You have not applied for a course yet</h2>
          <p className="mx-auto mt-2 max-w-md text-ink-soft">
            Choose a course, fill in the online admission form and print it. The institute approves your admission after
            checking your details.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button href="/dashboard/admission/new" variant="accent">
              Apply for a course
            </Button>
            <Button href="/computer-education" variant="outline">
              Browse courses
            </Button>
          </div>
        </Card>
      ) : (
        <ul className="space-y-4">
          {data.map((a) => (
            <li key={a.id}>
              <AdmissionItem a={a} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
