"use client";

import type { AdminStatsDto } from "@vc/shared";
import Link from "next/link";
import { usePortalQuery } from "@/components/portal/usePortalQuery";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Skeleton } from "@/components/ui/Skeleton";
import { cn } from "@/lib/cn";
import { QueryError } from "../table/QueryError";
import { useRole } from "../table/useRole";
import { PageHeader } from "./PageHeader";

interface StatCard {
  key: string;
  label: string;
  value: (s: AdminStatsDto) => number;
  sub?: (s: AdminStatsDto) => string;
  href: string;
  icon: IconName;
  /** A non-zero value needs someone to act. */
  attention?: boolean;
  adminOnly?: boolean;
}

const GROUPS: { title: string; cards: StatCard[] }[] = [
  {
    title: "Needs attention",
    cards: [
      { key: "admissions.pending", label: "Pending admissions", value: (s) => s.admissions.pending, href: "/admin/admissions?status=PENDING", icon: "clipboard", attention: true },
      { key: "enquiries.new", label: "New enquiries", value: (s) => s.enquiries.new, href: "/admin/enquiries?status=NEW", icon: "mail", attention: true },
      { key: "stampOrders.open", label: "Open stamp orders", sub: () => "New, confirmed or ready", value: (s) => s.stampOrders.open, href: "/admin/stamp-orders", icon: "stamp", attention: true },
      { key: "content.examsWithoutQuestions", label: "Exams without questions", value: (s) => s.content.examsWithoutQuestions, href: "/admin/exams", icon: "fileText", attention: true, adminOnly: true },
      { key: "certificates.pending", label: "Certificates waiting", sub: () => "Not yet available to students", value: (s) => s.certificates.pending, href: "/admin/certificates?status=PENDING", icon: "award" },
    ],
  },
  {
    title: "Students and exams",
    cards: [
      { key: "students.total", label: "Students", sub: (s) => `${s.students.newThisMonth} new this month`, value: (s) => s.students.total, href: "/admin/students", icon: "users" },
      { key: "admissions.approved", label: "Approved admissions", value: (s) => s.admissions.approved, href: "/admin/admissions?status=APPROVED", icon: "checkCircle" },
      { key: "admissions.completed", label: "Completed admissions", value: (s) => s.admissions.completed, href: "/admin/admissions?status=COMPLETED", icon: "graduationCap" },
      { key: "exams.inProgress", label: "Exams in progress", value: (s) => s.exams.inProgress, href: "/admin/results", icon: "clock" },
      {
        key: "exams.finishedThisMonth",
        label: "Exams finished this month",
        sub: (s) => `${s.exams.passedThisMonth} passed`,
        value: (s) => s.exams.finishedThisMonth,
        href: "/admin/results",
        icon: "trendingUp",
      },
      { key: "certificates.available", label: "Certificates issued", value: (s) => s.certificates.available, href: "/admin/certificates?status=AVAILABLE", icon: "award" },
      { key: "certificates.revoked", label: "Certificates revoked", value: (s) => s.certificates.revoked, href: "/admin/certificates?status=REVOKED", icon: "xCircle" },
      { key: "admissions.rejected", label: "Rejected admissions", value: (s) => s.admissions.rejected, href: "/admin/admissions?status=REJECTED", icon: "xCircle" },
      { key: "content.activeCourses", label: "Active courses", value: (s) => s.content.activeCourses, href: "/admin/courses", icon: "graduationCap", adminOnly: true },
    ],
  },
];

/** /admin: counts from GET /admin/stats; every card opens the matching (filtered) list. */
export function AdminDashboard() {
  const { data, error, errorStatus, loading, reload } = usePortalQuery<AdminStatsDto>("/admin/stats");
  const role = useRole();

  if (error) {
    return (
      <div className="space-y-6">
        <PageHeader title="Admin Dashboard" titleHi="प्रशासन डैशबोर्ड" />
        <QueryError error={error} status={errorStatus} onRetry={reload} />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="admin-stats" aria-busy={loading || undefined}>
      <PageHeader title="Admin Dashboard" titleHi="प्रशासन डैशबोर्ड" />
      {GROUPS.map((g) => {
        const cards = g.cards.filter((c) => !c.adminOnly || role === "ADMIN");
        const headingId = `stats-${g.title.replace(/\W+/g, "-").toLowerCase()}`;
        return (
          <section key={g.title} aria-labelledby={headingId}>
            <h2 id={headingId} className="mb-3 text-lg font-bold">
              {g.title}
            </h2>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] gap-4">
              {cards.map((c) => {
                const value = data ? c.value(data) : null;
                const needs = Boolean(c.attention && value);
                return (
                  <li key={c.key}>
                    <Link
                      href={c.href}
                      data-testid="stat-card"
                      data-key={c.key}
                      className={cn(
                        "flex h-full min-h-28 flex-col rounded-lg border bg-surface p-4 shadow-card transition-[box-shadow,border-color] hover:border-brand-200 hover:shadow-raised",
                        needs ? "border-warning-700/40" : "border-border",
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <Icon name={c.icon} size={22} className="text-brand-700" />
                        {needs ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-warning-50 px-2 py-0.5 text-xs font-semibold text-warning-700 ring-1 ring-warning-700/20">
                            <Icon name="alertTriangle" size={12} />
                            To do
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-2 font-heading text-3xl font-bold text-navy-900 tabular-nums" data-testid="stat-value">
                        {value ?? <Skeleton inline className="h-9 w-10" />}
                      </span>
                      <span className="text-sm font-semibold text-ink">{c.label}</span>
                      {data && c.sub ? <span className="text-xs text-ink-soft">{c.sub(data)}</span> : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
