"use client";

import type { DashboardDto } from "@vc/shared";
import Link from "next/link";
import { useEffect } from "react";
import { AdmissionStatusBadge } from "@/components/admission/AdmissionStatusBadge";
import { CertificateOverviewCard } from "@/components/certificates/CertificateOverviewCard";
import { ExamOverviewCard } from "@/components/exam/ExamOverviewCard";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { ADMISSION_STATUS_META, formatDate } from "@/lib/admission";
import { unreadStore } from "@/lib/notifications";
import { formatPhone } from "@/lib/phone";
import { Avatar } from "./Avatar";
import { PortalError } from "./PortalError";
import { usePortalQuery } from "./usePortalQuery";

const COUNTERS: { key: keyof DashboardDto["counts"]; label: string; labelHi: string; icon: IconName }[] = [
  { key: "totalCourses", label: "Total Courses", labelHi: "कुल कोर्स", icon: "graduationCap" },
  { key: "activeCourses", label: "Active Courses", labelHi: "सक्रिय कोर्स", icon: "zap" },
  { key: "completedCourses", label: "Completed Courses", labelHi: "पूर्ण कोर्स", icon: "checkCircle" },
  { key: "certificates", label: "Certificates", labelHi: "प्रमाणपत्र", icon: "award" },
];

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-2 border-b border-border py-2.5 last:border-0">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="min-w-0 font-medium break-words text-ink">{children}</dd>
    </div>
  );
}

/** Dashboard home: welcome card (photo + Reg ID), 4 counters, profile summary with masked Aadhaar, latest admission, online exam. */
export function DashboardOverview() {
  const { data, error, loading, reload } = usePortalQuery<DashboardDto>("/me/dashboard");

  useEffect(() => {
    if (data && typeof data.unreadNotifications === "number") unreadStore.set(data.unreadNotifications);
  }, [data]);

  if (error) return <PortalError message={error} onRetry={reload} />;

  const p = data?.profile;
  const unread = data?.unreadNotifications ?? 0;
  const latest = data?.latestAdmission;
  return (
    <div className="space-y-6" aria-busy={loading || undefined}>
      <Card padding="lg" className="flex flex-col gap-5 sm:flex-row sm:items-center">
        {p ? <Avatar src={p.photoUrl} name={p.fullName} size={88} /> : <Skeleton className="size-22 rounded-full" />}
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-bold sm:text-3xl">
            {p ? `Welcome, ${p.fullName}` : <Skeleton inline className="h-8 w-64 max-w-full" />}
          </h1>
          <p lang="hi" className="mt-1 text-ink-soft">
            मेरा डैशबोर्ड
          </p>
          <p className="mt-2 text-ink-soft">
            Student Registration ID:{" "}
            {p ? (
              <strong className="font-heading text-lg text-navy-900" data-testid="reg-no">
                {p.regNo}
              </strong>
            ) : (
              <Skeleton inline className="h-5 w-32" />
            )}
          </p>
        </div>
      </Card>

      {unread > 0 ? (
        <Link
          href="/dashboard/notifications"
          prefetch={false}
          data-testid="dashboard-unread"
          data-count={unread}
          className="flex min-h-11 items-center gap-3 rounded-lg border border-brand-200 bg-brand-50 p-4 font-heading font-semibold text-brand-700 hover:underline"
        >
          <Icon name="info" size={20} className="shrink-0" />
          <span className="min-w-0 flex-1">
            You have {unread} unread{" "}
            {unread === 1 ? "notification" : "notifications"}
          </span>
          <Icon name="arrowRight" size={18} className="shrink-0" />
        </Link>
      ) : null}

      <section aria-labelledby="counts-title">
        <h2 id="counts-title" className="sr-only">
          Your courses and certificates
        </h2>
        <ul className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          {COUNTERS.map((c) => (
            <li key={c.key}>
              <Card className="relative h-full" interactive={c.key === "certificates"}>
                <Icon name={c.icon} size={22} className="text-brand-700" />
                <p className="mt-3 font-heading text-3xl font-bold text-navy-900 tabular-nums" data-testid={`count-${c.key}`}>
                  {data ? data.counts[c.key] : <Skeleton inline className="h-9 w-10" />}
                </p>
                {c.key === "certificates" ? (
                  // Stretched link: the whole counter card opens My Certificates.
                  <Link
                    href="/dashboard/certificates"
                    prefetch={false}
                    data-testid="count-certificates-link"
                    className="text-sm font-semibold text-brand-700 after:absolute after:inset-0 after:rounded-lg hover:underline"
                  >
                    {c.label}
                    <span className="sr-only">: open My Certificates</span>
                  </Link>
                ) : (
                  <p className="text-sm font-semibold text-ink">{c.label}</p>
                )}
                <p lang="hi" className="text-xs text-ink-soft">
                  {c.labelHi}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[repeat(2,minmax(0,1fr))]">
        <Card padding="lg">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">My Profile</h2>
            <Button href="/dashboard/profile" variant="outline" size="sm" leftIcon={<Icon name="user" size={16} />}>
              Edit Profile
            </Button>
          </div>
          {p ? (
            <dl>
              <Row label="Name">{p.fullName}</Row>
              <Row label="Reg ID">{p.regNo}</Row>
              <Row label="Email">{p.email}</Row>
              <Row label="Mobile">{formatPhone(p.mobile)}</Row>
              <Row label="Aadhaar">
                <span data-testid="aadhaar-masked" className="tabular-nums">
                  {p.aadhaarMasked}
                </span>
              </Row>
            </dl>
          ) : (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((n) => (
                <Skeleton key={n} className="h-6 w-full" />
              ))}
            </div>
          )}
        </Card>

        <Card padding="lg" data-testid="latest-admission">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold">My Admission</h2>
            <Link href="/dashboard/admission" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-brand-700 hover:underline">
              View all
              <Icon name="arrowRight" size={16} />
            </Link>
          </div>
          {!data ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-6 w-full" />
              ))}
            </div>
          ) : latest ? (
            <div className="space-y-3">
              <dl>
                <Row label="Course">{latest.courseName}</Row>
                <Row label="Admission No">
                  <span className="tabular-nums">{latest.admissionNo}</span>
                </Row>
                <Row label="Applied on">{formatDate(latest.createdAt)}</Row>
                <Row label="Status">
                  <AdmissionStatusBadge status={latest.status} hindi />
                </Row>
              </dl>
              <p className="text-sm text-ink-soft">{ADMISSION_STATUS_META[latest.status].help}</p>
              {latest.status === "REJECTED" && latest.remarks ? (
                <p className="rounded-md border border-danger-700/25 bg-danger-50 p-3 text-sm">
                  <span className="font-semibold text-danger-700">Reason: </span>
                  {latest.remarks}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-3">
                <Button href={`/dashboard/admission/${encodeURIComponent(latest.id)}/print`} variant="outline" size="sm" leftIcon={<Icon name="fileText" size={16} />}>
                  View / Print form
                </Button>
                <Button href="/dashboard/admission" variant="outline" size="sm">
                  My Admission
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3 text-ink-soft">
              <p>You have not applied for a course yet. Fill in the online admission form and print it in a few minutes.</p>
              <div className="flex flex-wrap gap-3">
                <Button href="/dashboard/admission/new" variant="accent" size="sm" rightIcon={<Icon name="arrowRight" size={16} />}>
                  Apply for a course
                </Button>
                <Button href="/computer-education" variant="outline" size="sm">
                  Browse courses
                </Button>
              </div>
            </div>
          )}
        </Card>

        <ExamOverviewCard enabled={Boolean(data)} />
        <CertificateOverviewCard enabled={Boolean(data)} />
      </div>
    </div>
  );
}
