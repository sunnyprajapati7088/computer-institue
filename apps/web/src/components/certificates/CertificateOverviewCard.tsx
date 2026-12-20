"use client";

import type { CertificateDto } from "@vc/shared";
import Link from "next/link";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { formatDate } from "@/lib/admission";
import { CERTIFICATE_DELAY_DAYS, certificateHref, featuredCertificate } from "@/lib/certificate";
import { CertificateStatusBadge } from "./CertificateStatusBadge";

/**
 * Dashboard "My Certificates" card: the latest available certificate, else the next pending release date.
 * `enabled` delays the request until the dashboard itself has loaded (as ExamOverviewCard).
 */
export function CertificateOverviewCard({ enabled }: { enabled: boolean }) {
  const { data, error } = usePortalQuery<CertificateDto[]>(enabled ? "/me/certificates" : null);
  const cert = data ? featuredCertificate(data) : undefined;

  return (
    <Card padding="lg" data-testid="certificate-overview" data-status={cert?.status}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">My Certificates</h2>
        <Link href="/dashboard/certificates" prefetch={false} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
          View all
          <Icon name="arrowRight" size={16} />
        </Link>
      </div>
      {error ? (
        <p className="text-sm text-ink-soft">Could not load your certificates right now. Open My Certificates to try again.</p>
      ) : !data ? (
        <div className="space-y-3">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-11 w-36" />
        </div>
      ) : cert ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="min-w-0 font-semibold break-words text-ink">{cert.courseName}</p>
            <CertificateStatusBadge status={cert.status} />
          </div>
          <p className="text-sm text-ink-soft">
            Certificate ID <span className="font-semibold text-ink tabular-nums">{cert.certNo}</span> · Grade {cert.grade}
          </p>
          {cert.status === "AVAILABLE" ? (
            <Button href={certificateHref(cert.id)} variant="accent" size="sm" leftIcon={<Icon name="award" size={16} />}>
              View certificate
            </Button>
          ) : (
            <p className="text-sm text-ink">
              Available on <strong>{formatDate(cert.availableAt)}</strong> ({CERTIFICATE_DELAY_DAYS} days after the result).
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-ink-soft">
          {data.length > 0
            ? "Your certificates are listed under My Certificates."
            : `Pass your course's online exam to earn a certificate. It is released ${CERTIFICATE_DELAY_DAYS} days after the result.`}
        </p>
      )}
    </Card>
  );
}
