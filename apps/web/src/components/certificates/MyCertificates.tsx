"use client";

import { SITE, telLink, type CertificateDto } from "@vc/shared";
import Link from "next/link";
import { PortalError } from "@/components/portal/PortalError";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDate } from "@/lib/admission";
import { CERTIFICATE_DELAY_DAYS, certificateHref } from "@/lib/certificate";
import { formatPercent } from "@/lib/exam";
import { formatPhone } from "@/lib/phone";
import { CertificateStatusBadge } from "./CertificateStatusBadge";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2 border-b border-border py-2 last:border-0">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="min-w-0 font-medium break-words text-ink">{children}</dd>
    </div>
  );
}

export function CertificateCard({ cert }: { cert: CertificateDto }) {
  const titleId = `cert-${cert.id}-title`;
  return (
    <Card
      className="flex h-full flex-col gap-4"
      data-testid="certificate-card"
      data-status={cert.status}
      data-cert-no={cert.status === "PENDING" ? undefined : cert.certNo}
      aria-labelledby={titleId}
      role="article"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 id={titleId} className="min-w-0 text-lg font-bold break-words">
          {cert.courseName}
        </h2>
        <CertificateStatusBadge status={cert.status} hindi />
      </div>
      <dl>
        {/* Hidden until release: the public verify page answers "not found" for a pending certificate. */}
        {cert.status !== "PENDING" ? (
          <Row label="Certificate ID">
            <span className="font-heading tracking-wide tabular-nums" data-testid="certificate-no">
              {cert.certNo}
            </span>
          </Row>
        ) : null}
        <Row label="Marks">
          <span className="tabular-nums">{cert.marks}</span>
        </Row>
        <Row label="Percentage">
          <span className="tabular-nums">{formatPercent(cert.percent)}</span>
        </Row>
        <Row label="Grade">{cert.grade}</Row>
        <Row label="Result date">{formatDate(cert.resultAt)}</Row>
      </dl>

      <div className="mt-auto space-y-3">
        {cert.status === "AVAILABLE" ? (
          <Button
            href={certificateHref(cert.id)}
            variant="primary"
            size="sm"
            leftIcon={<Icon name="award" size={16} />}
            aria-label={`View certificate ${cert.certNo} (${cert.courseName})`}
            data-testid="view-certificate"
          >
            View certificate
          </Button>
        ) : cert.status === "PENDING" ? (
          <div className="rounded-md border border-warning-700/25 bg-warning-50 p-3 text-sm" data-testid="certificate-pending">
            <p className="font-semibold text-warning-700">
              Available on <span data-testid="certificate-available-on">{formatDate(cert.availableAt)}</span>
            </p>
            <p className="mt-1 text-ink">
              Certificates are released {CERTIFICATE_DELAY_DAYS} days after the result. You will get a notification and an email when
              yours is ready.
            </p>
          </div>
        ) : (
          <div className="rounded-md border border-danger-700/25 bg-danger-50 p-3 text-sm" data-testid="certificate-revoked">
            <p className="font-semibold text-danger-700">
              Revoked{cert.revokedAt ? ` on ${formatDate(cert.revokedAt)}` : ""}
            </p>
            {cert.revokeReason ? (
              <p className="mt-1 text-ink">
                <span className="font-semibold">Reason: </span>
                <span data-testid="certificate-revoke-reason">{cert.revokeReason}</span>
              </p>
            ) : null}
            <p className="mt-1 text-ink">
              This certificate is not valid. Please contact the institute: call{" "}
              <a className="font-semibold text-brand-700 underline" href={telLink(SITE.phones[0])}>
                {formatPhone(SITE.phones[0])}
              </a>{" "}
              or visit the office.
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

/** /dashboard/certificates: GET /me/certificates (newest first; PENDING, AVAILABLE and REVOKED). */
export function MyCertificates() {
  const { data, error, loading, reload } = usePortalQuery<CertificateDto[]>("/me/certificates");

  return (
    <div className="space-y-6" aria-busy={loading || undefined}>
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">My Certificates</h1>
        <p lang="hi" className="text-ink-soft">
          मेरे प्रमाण पत्र
        </p>
      </div>

      {error ? (
        <PortalError message={error} onRetry={reload} />
      ) : !data ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[repeat(2,minmax(0,1fr))]">
          {[1, 2].map((n) => (
            <Card key={n} className="space-y-3">
              <Skeleton className="h-6 w-2/3" />
              {[1, 2, 3, 4].map((m) => (
                <Skeleton key={m} className="h-6 w-full" />
              ))}
            </Card>
          ))}
        </div>
      ) : data.length === 0 ? (
        <Card padding="lg" className="text-center" data-testid="certificates-empty">
          <Icon name="award" size={40} className="mx-auto text-brand-700" />
          <h2 className="mt-3 text-xl font-bold">No certificates yet</h2>
          <p className="mx-auto mt-2 max-w-md text-ink-soft">
            Pass the online exam for your course and your certificate appears here. It is released {CERTIFICATE_DELAY_DAYS} days after
            the result.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Button href="/dashboard/exams" variant="accent">
              Go to Online Examination
            </Button>
          </div>
        </Card>
      ) : (
        <>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-[repeat(2,minmax(0,1fr))]" aria-label="Your certificates">
            {data.map((c) => (
              <li key={c.id} className="min-w-0">
                <CertificateCard cert={c} />
              </li>
            ))}
          </ul>
          <p className="text-sm text-ink-soft">
            Anyone can check a certificate on the{" "}
            <Link href="/certificate-verification" className="font-semibold text-brand-700 hover:underline">
              Certificate Verification
            </Link>{" "}
            page with its Certificate ID or QR code.
          </p>
        </>
      )}
    </div>
  );
}
